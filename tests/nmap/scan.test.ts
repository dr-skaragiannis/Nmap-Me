// The simulator against facts verified on the real scanme.nmap.org (2026-11-30) and Nmap's behaviour.
import { runLine, probe } from '../../src/nmap/scan';
import { SCANME, RANGE } from '../../src/nmap/hosts';
import { parsePorts } from '../../src/nmap/parse';
import { exec, newShell } from '../../src/nmap/shell';
import { MISSIONS } from '../../src/game/missions';

const vault = RANGE.find((h) => h.name === 'vault.range.lab')!;
const files = RANGE.find((h) => h.name === 'files.range.lab')!;

describe('scanme.nmap.org', () => {
  test('default scan: 4 open (31337 tcpwrapped, as documented), 996 closed (conn-refused unprivileged, reset as root)', () => {
    const r = runLine('nmap scanme.nmap.org');
    expect(r.hosts[0].open.map((p) => p.port)).toEqual([22, 80, 9929, 31337]);
    expect(r.text).toContain('Not shown: 996 closed tcp ports (conn-refused)');
    expect(runLine('sudo nmap scanme.nmap.org').text).toContain('Not shown: 996 closed tcp ports (reset)');
  });
  test('-sV matches the banners the real host sends', () => {
    const t = runLine('sudo nmap -sV scanme.nmap.org').text;
    expect(t).toMatch(/22\/tcp\s+open\s+ssh\s+OpenSSH 6\.6\.1p1 Ubuntu 2ubuntu2\.13 \(Ubuntu Linux; protocol 2\.0\)/);
    expect(t).toMatch(/80\/tcp\s+open\s+http\s+Apache httpd 2\.4\.7 \(\(Ubuntu\)\)/);
    expect(t).toContain('|_http-server-header: Apache/2.4.7 (Ubuntu)');
  });
  test('scripts: real title and host key fingerprints', () => {
    const t = runLine('nmap -sC scanme.nmap.org').text;
    expect(t).toContain('|_http-title: Go ahead and ScanMe!');
    expect(t).toContain('|_  256 33:fa:91:0f:e0:e1:7b:1f:6d:05:a2:b0:f1:54:41:56 (ED25519)');
  });
  test('UDP 123 is NTP; full UDP scans are slow because of ICMP rate limiting', () => {
    expect(runLine('sudo nmap -sU -p 123 scanme.nmap.org').hosts[0].open[0].service).toBe('ntp');
    expect(runLine('sudo nmap -sU scanme.nmap.org').seconds).toBeGreaterThan(900);
  });
  test('raw-packet scans and -O need root', () => {
    expect(runLine('nmap -sS scanme.nmap.org').text).toContain('requires root privileges');
    expect(runLine('nmap -O scanme.nmap.org').text).toContain('TCP/IP fingerprinting (for OS scan) requires root privileges');
  });
  test('footer names what ran', () => {
    expect(runLine('sudo nmap -O scanme.nmap.org').text).toContain('OS detection performed.');
    expect(runLine('sudo nmap -A scanme.nmap.org').text).toContain('OS and Service detection performed.');
  });
});

describe('probe states', () => {
  test('SYN, ACK, FIN and UDP verdicts', () => {
    expect(probe(SCANME, 22, 'tcp', 'sS').state).toBe('open');
    expect(probe(SCANME, 23, 'tcp', 'sS').state).toBe('closed');
    expect(probe(vault, 80, 'tcp', 'sS').state).toBe('filtered');
    expect(probe(vault, 22, 'tcp', 'sA').state).toBe('filtered'); // stateful firewall
    expect(probe(RANGE[0], 80, 'tcp', 'sA').state).toBe('unfiltered');
    expect(probe(SCANME, 22, 'tcp', 'sX').state).toBe('open|filtered');
    expect(probe(SCANME, 23, 'tcp', 'sX').state).toBe('closed');
    expect(probe(files, 445, 'tcp', 'sX').state).toBe('closed'); // Windows ignores RFC 793
    expect(probe(SCANME, 53, 'udp', 'sU').state).toBe('closed');
  });
  test('host discovery misses the Windows host until -Pn or a probe it answers', () => {
    expect(runLine('sudo nmap -sn 10.10.10.0/24').upCount).toBe(5);
    expect(runLine('sudo nmap 10.10.10.20').text).toContain('Host seems down');
    expect(runLine('sudo nmap -Pn 10.10.10.20').hosts[0].open.length).toBe(4);
  });
  test('the vault service hides outside the top 1000', () => {
    expect(runLine('sudo nmap 10.10.10.66').hosts[0].open.map((p) => p.port)).toEqual([22, 443]);
    expect(runLine('sudo nmap -p- 10.10.10.66').hosts[0].open.map((p) => p.port)).toEqual([22, 443, 47823]);
  });
});

describe('scope and parsing', () => {
  test('out-of-scope targets are refused', () => {
    for (const t of ['google.com', '8.8.8.8', '10.10.0.0/16', '192.168.1.0/24']) expect(runLine(`nmap ${t}`).ok).toBe(false);
  });
  test('port specs', () => {
    expect(parsePorts('22,80-82')).toEqual({ kind: 'list', ports: [{ port: 22, proto: undefined }, { port: 80, proto: undefined }, { port: 81, proto: undefined }, { port: 82, proto: undefined }], all: false });
    expect(typeof parsePorts('90-80')).toBe('string');
    expect(runLine('nmap -p22 scanme.nmap.org').hosts[0].scanned.tcp).toBe(1);
  });
  test('shell: -oA files can be read back and grepped', () => {
    const sh = newShell();
    exec(sh, 'nmap -oA scan scanme.nmap.org');
    expect(exec(sh, 'ls').text).toContain('scan.gnmap');
    expect(exec(sh, 'cat scan.gnmap | grep open').text).toContain('22/open/tcp//ssh///');
    expect(exec(sh, 'grep nping scan.nmap').text).toContain('9929/tcp');
  });
});

describe('campaign', () => {
  test('eleven missions (eight red, two blue, one evasion), numbered in order, unique ids', () => {
    expect(MISSIONS.map((m) => m.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(11);
    expect(MISSIONS.filter((m) => m.side === 'blue').map((m) => m.n)).toEqual([9, 10]);
  });
  test('every objective names a command, and every command stays in scope', () => {
    for (const m of MISSIONS) for (const o of m.objectives) {
      expect(o.cmd, `${m.id}:${o.id}`).toBeTruthy();
      expect(runLine(o.cmd!).error ?? '').not.toContain('NmapLab scans only');
    }
  });
});

describe('live-dependent flags', () => {
  test('a fromOutput flag also accepts the value in the student\'s own live output', async () => {
    const { checkFlag } = await import('../../src/game/check');
    const o = { id: 'hops', xp: 20, title: ['', ''], task: ['', ''], hint: ['', ''], solution: ['', ''], flag: { kind: 'lab', answers: ['14'], fromOutput: /^Network Distance: (\d+) hops?/m } } as const;
    const obj = o as unknown as Parameters<typeof checkFlag>[0];
    expect(checkFlag(obj, '14')).toBe(true);
    expect(checkFlag(obj, '11')).toBe(false);
    expect(checkFlag(obj, '11', ['OS details: Linux 4.15 - 5.19\nNetwork Distance: 11 hops'])).toBe(true);
  });
});

describe('rate options and IPv6', () => {
  test('--max-rate and friends are accepted; -6 explains it is not simulated', () => {
    expect(runLine('nmap --max-rate 50 -p 22 scanme.nmap.org').ok).toBe(true);
    expect(runLine('sudo nmap --min-rate 1000 --max-retries 1 -p 22 scanme.nmap.org').ok).toBe(true);
    expect(runLine('nmap --max-rate fast scanme.nmap.org').ok).toBe(false);
    expect(runLine('sudo nmap -6 scanme.nmap.org').text).toContain('not simulated');
  });
});

describe('mission map', () => {
  test('there is a map slot for every mission', async () => {
    const src = (await import('node:fs')).readFileSync('src/ui/Screens.tsx', 'utf8');
    const slots = (/const NODES[^=]*= \[(.*)\];/.exec(src)![1].match(/\[\d+, \d+\]/g) ?? []).length;
    expect(slots).toBeGreaterThanOrEqual(MISSIONS.length);
  });
});

describe('evasion options (book ch. 10), as Nmap 7.99 behaves on Kali', () => {
  test('--mtu must be a multiple of 8', () => {
    expect(runLine('sudo nmap --mtu 10 -p 80 scanme.nmap.org').text).toBe('Data payload MTU must be >0 and multiple of 8\nQUITTING!');
    expect(runLine('sudo nmap --mtu 16 -p 80 scanme.nmap.org').text).toContain('80/tcp open');
  });
  test('-f and -g leave the result unchanged', () => {
    expect(runLine('sudo nmap -f -g 53 -p 22,80 scanme.nmap.org').text).toContain('22/tcp open');
  });
  test('--badsum: the real host drops every probe; without root the kernel fixes the sum', () => {
    expect(runLine('sudo nmap --badsum -p 80 scanme.nmap.org').text).toContain('80/tcp filtered http');
    expect(runLine('nmap --badsum -p 80 scanme.nmap.org').text).toContain('80/tcp open');
  });
  test('-D RND:5,ME: every raw probe leaves from six sources; -g sets the source port', async () => {
    const { trafficOf, decoyList } = await import('../../src/blue/traffic');
    expect(decoyList(['RND:5', 'ME'], 'x')).toHaveLength(6);
    const pk = trafficOf(runLine('sudo nmap -Pn -D RND:5,ME -g 53 -p 22 10.10.10.10'));
    const syn = pk.filter((p) => p.dir === 'out' && p.flags === 'S' && p.dport === 22);
    expect(new Set(syn.map((p) => p.src)).size).toBe(6);
    expect(syn.every((p) => p.sport === 53)).toBe(true);
    // Replies go only to the real address.
    expect(new Set(pk.filter((p) => p.dir === 'in').map((p) => p.dst))).toEqual(new Set(['10.10.99.5']));
  });
});
