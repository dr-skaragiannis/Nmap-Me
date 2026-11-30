import { runLine } from '../../src/nmap/scan';
import { trafficOf, NSE_UA, type Packet } from '../../src/blue/traffic';
import { evaluate, eveJson, fastLog, flagsMatch, parseRules, validateOutput, REFERENCE_RULES, STARTER_RULES } from '../../src/blue/suricata';
import { exec, newShell, EVE_PATH } from '../../src/nmap/shell';
import { jq } from '../../src/blue/jq';
import { tcpdumpFlags } from '../../src/blue/tcpdump';

const T0 = new Date(2026, 10, 30, 9, 41);
const pk = (line: string) => trafficOf(runLine(line, T0));
const to = (ps: Packet[], port: number, dir: 'out' | 'in') => ps.filter((p) => p.proto === 'TCP' && (dir === 'out' ? p.dport : p.sport) === port && p.dir === dir).map((p) => p.flags);

describe('traffic', () => {
  test('SYN scan: open S/SA/R, closed S/RA, filtered S then a retry', () => {
    const web = pk('sudo nmap -sS -Pn -p 22,23 10.10.10.10');
    expect(to(web, 22, 'out')).toEqual(['S', 'R']);
    expect(to(web, 22, 'in')).toEqual(['SA']);
    expect(to(web, 23, 'in')).toEqual(['RA']);
    const vault = pk('sudo nmap -sS -Pn -p 80 10.10.10.66');
    expect(to(vault, 80, 'out')).toEqual(['S', 'S']);
    expect(to(vault, 80, 'in')).toEqual([]);
  });
  test('connect scan completes the handshake', () => {
    expect(to(pk('nmap -Pn -p 22 10.10.10.10'), 22, 'out')).toEqual(['S', 'A', 'RA']);
  });
  test('ACK, FIN, NULL and Xmas flags; Windows resets them all', () => {
    expect(to(pk('sudo nmap -sA -Pn -p 53 10.10.10.1'), 53, 'in')).toEqual(['R']);
    expect(to(pk('sudo nmap -sX -Pn -p 22 10.10.10.10'), 22, 'out')).toEqual(['FPU', 'FPU']);
    expect(to(pk('sudo nmap -sN -Pn -p 23 10.10.10.10'), 23, 'out')).toEqual(['']);
    expect(to(pk('sudo nmap -sN -Pn -p 23 10.10.10.10'), 23, 'in')).toEqual(['RA']);
    expect(to(pk('sudo nmap -sF -Pn -p 445 10.10.10.20'), 445, 'in')).toEqual(['RA']);
  });
  test('UDP: ICMP port unreachable for closed, a reply for open', () => {
    const ps = pk('sudo nmap -sU -Pn -p 161,162 10.10.10.50');
    expect(ps.some((p) => p.dir === 'in' && p.proto === 'UDP' && p.sport === 161)).toBe(true);
    expect(ps.some((p) => p.proto === 'ICMP' && p.icmp!.type === 3 && p.icmp!.code === 3 && /162/.test(p.payload ?? ''))).toBe(true);
  });
  test('discovery probes as root: echo, SYN 443, ACK 80, timestamp', () => {
    const ps = pk('sudo nmap -sn 10.10.10.30');
    expect(ps.filter((p) => p.dir === 'out').map((p) => p.proto === 'ICMP' ? `icmp${p.icmp!.type}` : `${p.flags}${p.dport}`)).toEqual(['icmp8', 'S443', 'A80', 'icmp13']);
  });
  test('-sV and NSE put banners and the NSE User-Agent on the wire', () => {
    const ps = pk('sudo nmap -sV -sC -p 22,80 10.10.10.10');
    expect(ps.some((p) => p.dir === 'in' && (p.payload ?? '').startsWith('SSH-2.0-OpenSSH_8.9p1'))).toBe(true);
    expect(ps.some((p) => p.dir === 'out' && (p.payload ?? '').includes(`User-Agent: ${NSE_UA}`))).toBe(true);
  });
  test('scanme is not watched; -p- stays under the packet budget but keeps every open port', () => {
    expect(pk('sudo nmap scanme.nmap.org')).toEqual([]);
    const all = pk('sudo nmap -p- 10.10.10.66');
    expect(all.length).toBeLessThanOrEqual(5000);
    expect(all.some((p) => p.dport === 47823 && p.flags === 'S')).toBe(true);
    expect(all.every((p, i) => i === 0 || all[i - 1].t <= p.t)).toBe(true);
  });
});

describe('suricata parser', () => {
  test('reference and starter rules load cleanly', () => {
    expect(parseRules(REFERENCE_RULES).errors).toEqual([]);
    expect(parseRules(REFERENCE_RULES).rules.length).toBe(8);
    expect(parseRules(STARTER_RULES).errors).toEqual([]);
  });
  test('an Emerging Threats style rule parses', () => {
    const et = 'alert http $HOME_NET any -> $EXTERNAL_NET any (msg:"ET SCAN Nmap Scripting Engine User-Agent Detected (Nmap Scripting Engine)"; flow:established,to_server; http.user_agent; content:"Nmap Scripting Engine"; nocase; fast_pattern; reference:url,doc.emergingthreats.net/2009358; classtype:web-application-attack; sid:2009358; rev:8; metadata:created_at 2010_07_30;)';
    const r = parseRules(et);
    expect(r.errors).toEqual([]);
    expect(r.rules[0].contents[0]).toMatchObject({ buffer: 'http.user_agent', nocase: true });
  });
  test.each([
    ['alert tcp any any -> any any (msg:"x";)', 'Signature missing required value "sid".'],
    ['alrt tcp any any -> any any (sid:1;)', '"alrt" is not a valid action'],
    ['alert tcp any any => any any (sid:1;)', '"=>" is not a valid direction modifier, "->" and "<>" are supported.'],
    ['alert tcp any any -> any any (flags:Q; sid:1;)', 'invalid flag "Q" in "flags:Q"'],
    ['alert tcp any any -> any any (msg:"x"; sid:1)', 'no terminating ";" found'],
    ['alert tcp $FOO any -> any any (sid:1;)', 'Variable "$FOO" is not defined in configuration'],
    ['alert tcp any 70000 -> any any (sid:1;)', 'failed to parse port "70000"'],
    ['alert tcp any any -> any any (foo:1; sid:1;)', "unknown rule keyword 'foo'."],
    ['alert tcp any any -> any any (classtype:nope; sid:1;)', 'unknown classtype "nope"'],
  ])('%s', (rule, message) => {
    expect(parseRules(rule).errors[0].message).toBe(message);
  });
  test('duplicate sids and validateOutput', () => {
    const two = 'alert icmp any any -> any any (sid:5;)\nalert icmp any any -> any any (sid:5;)';
    expect(parseRules(two).errors[0]).toEqual({ line: 2, message: 'Duplicate signature "5"' });
    expect(validateOutput(two).text).toContain('1 rules successfully loaded, 1 rules failed');
    expect(validateOutput(REFERENCE_RULES).ok).toBe(true);
  });
});

describe('matching and thresholds', () => {
  test('flags: exact, order-free, 0, modifiers and masks', () => {
    const f = (spec: string) => parseRules(`alert tcp any any -> any any (flags:${spec}; sid:1;)`).rules[0].flags!;
    expect(flagsMatch(f('FPU'), 'FPU')).toBe(true);
    expect(flagsMatch(f('UPF'), 'FPU')).toBe(true);
    expect(flagsMatch(f('S'), 'SA')).toBe(false);
    expect(flagsMatch(f('S+'), 'SA')).toBe(true);
    expect(flagsMatch(f('*SF'), 'F')).toBe(true);
    expect(flagsMatch(f('!S'), 'A')).toBe(true);
    expect(flagsMatch(f('0'), '')).toBe(true);
    expect(flagsMatch(f('0'), 'S')).toBe(false);
    expect(flagsMatch(f('S,CE'), 'SCE')).toBe(true);
  });
  test('detection_filter alerts from the (count+1)th match within the window', () => {
    const rules = parseRules('alert tcp any any -> $HOME_NET any (msg:"syn"; flags:S; detection_filter:track by_src, count 3, seconds 10; sid:1;)').rules;
    const syn = (t: number, dport: number): Packet => ({ t, src: '10.10.99.5', sport: 1, dst: '10.10.10.10', dport, proto: 'TCP', flags: 'S', dir: 'out', len: 44 });
    expect(evaluate(rules, [1, 2, 3, 4, 5].map((i) => syn(i, i)), T0).map((a) => a.pkt.dport)).toEqual([4, 5]);
    expect(evaluate(rules, [1, 2, 3, 20, 21, 22].map((t) => syn(t, t)), T0)).toEqual([]);
  });
  test('threshold limit, threshold and both', () => {
    const r = (type: string) => parseRules(`alert tcp any any -> any any (flags:S; threshold:type ${type}, track by_src, count 2, seconds 60; sid:1;)`).rules;
    const ps = [1, 2, 3, 4, 5].map((t): Packet => ({ t, src: 'a', sport: 1, dst: '10.10.10.1', dport: t, proto: 'TCP', flags: 'S', dir: 'out', len: 44 }));
    expect(evaluate(r('limit'), ps, T0).length).toBe(2);
    expect(evaluate(r('threshold'), ps, T0).length).toBe(2);
    expect(evaluate(r('both'), ps, T0).length).toBe(1);
  });
  test('content nocase in the User-Agent buffer, and pass rules silence', () => {
    const ps = pk('sudo nmap -sC -p 80 10.10.10.10');
    const ua = parseRules('alert http any any -> any any (http.user_agent; content:"nmap scripting"; nocase; sid:1;)').rules;
    const cased = parseRules('alert http any any -> any any (http.user_agent; content:"nmap scripting"; sid:1;)').rules;
    expect(evaluate(ua, ps, T0).length).toBe(1);
    expect(evaluate(cased, ps, T0).length).toBe(0);
    const pass = parseRules('pass tcp any any -> any 80 (sid:2;)\nalert http any any -> any any (http.user_agent; content:"Nmap"; sid:1;)').rules;
    expect(evaluate(pass, ps, T0).length).toBe(0);
  });
});

describe('logs', () => {
  const alerts = evaluate(parseRules(REFERENCE_RULES).rules, pk('sudo nmap -sX -p 22 10.10.10.10'), T0);
  test('eve.json alert shape', () => {
    const ev = JSON.parse(eveJson(alerts).split('\n')[0]);
    expect(Object.keys(ev)).toEqual(['timestamp', 'flow_id', 'in_iface', 'event_type', 'src_ip', 'src_port', 'dest_ip', 'dest_port', 'proto', 'alert']);
    expect(ev.timestamp).toMatch(/^2026-11-30T09:41:\d\d\.\d{6}[+-]\d{4}$/);
    expect(ev.alert).toMatchObject({ action: 'allowed', gid: 1, signature_id: 1000003, rev: 1, signature: 'NMAPLAB Xmas scan', category: 'Attempted Information Leak', severity: 2 });
  });
  test('fast.log line format', () => {
    expect(fastLog(alerts, T0).split('\n')[0]).toMatch(/^11\/30\/2026-09:41:\d\d\.\d{6} {2}\[\*\*\] \[1:1000003:1\] NMAPLAB Xmas scan \[\*\*\] \[Classification: Attempted Information Leak\] \[Priority: 2\] \{TCP\} 10\.10\.99\.5:\d+ -> 10\.10\.10\.10:22$/);
  });
  test('drop rules are logged as blocked only in IPS mode', () => {
    const rules = parseRules('drop tcp any any -> $HOME_NET any (msg:"x"; flags:FPU; sid:9;)').rules;
    const ps = pk('sudo nmap -sX -p 22 10.10.10.10');
    expect(evaluate(rules, ps, T0)[0].action).toBe('allowed');
    expect(evaluate(rules, ps, T0, { ips: true })[0].action).toBe('blocked');
    expect(fastLog(evaluate(rules, ps, T0, { ips: true }), T0)).toContain('[Drop] [**]');
  });
  test('tcpdump flag notation', () => {
    expect(['S', 'SA', 'RA', 'R', 'A', 'FPU', '', 'PA'].map(tcpdumpFlags)).toEqual(['S', 'S.', 'R.', 'R', '.', 'FPU', 'none', 'P.']);
  });
});

describe('response and shell', () => {
  test('a blocked source sees the range as filtered; scanme is unaffected', () => {
    const d = { blocked: ['10.10.99.5'], ipsDrop: false };
    expect(runLine('sudo nmap -Pn -p 22,443 10.10.10.66', T0, d).hosts[0].ports.map((p) => p.state)).toEqual(['filtered', 'filtered']);
    expect(runLine('sudo nmap -sn 10.10.10.0/24', T0, d).upCount).toBe(0);
    expect(runLine('nmap -p 22 scanme.nmap.org', T0, d).hosts[0].open.length).toBe(1);
  });
  test('rules, logs, jq, tcpdump and iptables in the shell', () => {
    const sh = newShell(() => T0);
    expect(exec(sh, 'cp reference.rules local.rules').text).toContain('Permission denied');
    exec(sh, 'sudo cp reference.rules local.rules');
    expect(exec(sh, 'sudo suricata -T -S local.rules').text).toContain('8 rules successfully loaded');
    const out = exec(sh, 'sudo nmap -sN -p 22,23 10.10.10.10');
    expect(out.alerts!.length).toBeGreaterThan(0);
    expect(exec(sh, 'tail -n 1 fast.log').text).toContain('NMAPLAB NULL scan');
    expect(exec(sh, "jq -r '.alert.signature' eve.json | sort | uniq -c").text).toMatch(/^\s+\d+ NMAPLAB NULL scan$/m);
    expect(exec(sh, "jq -c 'select(.dest_port==23) | .dest_ip' eve.json").text.split('\n')[0]).toBe('"10.10.10.10"');
    expect(exec(sh, 'tcpdump -nn -r capture.pcap port 23').text).toMatch(/Flags \[none\]/);
    expect(exec(sh, 'iptables -A INPUT -s 10.10.99.5 -j DROP').text).toContain('Permission denied');
    exec(sh, 'sudo iptables -A INPUT -s 10.10.99.5 -j DROP');
    expect(exec(sh, 'sudo iptables -L').text).toContain('DROP       all  --  10.10.99.5');
    expect(exec(sh, 'sudo nmap -Pn -p 22 10.10.10.10').scan!.hosts[0].ports[0].state).toBe('filtered');
    exec(sh, 'sudo iptables -D INPUT -s 10.10.99.5 -j DROP');
    expect(exec(sh, 'sudo nmap -Pn -p 22 10.10.10.10').scan!.hosts[0].ports[0].state).toBe('open');
    exec(sh, "echo 'alert tcp any any -> any any (msg:\"bad\";)' >> local.rules");
    expect(exec(sh, 'sudo suricata -T -S local.rules').text).toContain('Error: detect-parse: Signature missing required value "sid".');
    expect(sh.files[EVE_PATH].split('\n').filter(Boolean).every((l) => JSON.parse(l).event_type === 'alert')).toBe(true);
  });
  test('jq basics', () => {
    const lines = '{"a":{"b":1},"s":"x"}\n{"a":{"b":2},"s":"y"}';
    expect(jq(['.a.b'], lines)).toBe('1\n2');
    expect(jq(['-r', 'select(.a.b==2) | .s'], lines)).toBe('y');
    expect(jq(['.nope('], lines)).toMatch(/^jq: error/);
  });
});
