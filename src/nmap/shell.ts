// The operator's shell: a handful of commands around the nmap simulator, with a
// tiny in-memory file system so -oN/-oG/-oX files can be read back with cat/grep.
// The blue side lives here too: Suricata watching the training range (rules,
// eve.json, fast.log, a capture to read with tcpdump) and the gateway firewall.
import { runNmap, type ScanResult } from './scan';
import { tokenize } from './parse';
import { trafficOf, type Packet } from '../blue/traffic';
import { evaluate, eveJson, fastLog, parseRules, validateOutput, REFERENCE_RULES, RULES_PATH, STARTER_RULES, SURICATA_VERSION, type Alert } from '../blue/suricata';
import { noDefense, type Defense } from '../blue/response';
import { incidentFiles } from '../blue/incident';
import { jq } from '../blue/jq';
import { tcpdump } from '../blue/tcpdump';

export const EVE_PATH = '/var/log/suricata/eve.json';
export const FAST_PATH = '/var/log/suricata/fast.log';
export const REF_PATH = '/usr/share/nmaplab/reference.rules';
export const PCAP = 'capture.pcap';

export interface Shell {
  files: Record<string, string>;
  history: string[];
  /** The text of /etc/suricata/rules/local.rules (the UI's rule editor writes it directly). */
  rules: string;
  /** Firewall blocks and IPS mode on the range gateway. */
  defense: Defense;
  /** The last capture of range traffic, for tcpdump, and when it started. */
  lastPackets: Packet[];
  lastStart: Date;
  /** Clock for scans and log timestamps (tests fix it). */
  clock: () => Date;
}

export interface ShellOut {
  text: string;
  clear?: boolean;
  scan?: ScanResult;
  /** argv after `nmap`, for live mode. */
  nmapArgv?: string[];
  privileged?: boolean;
  /** Suricata alerts and captured packets produced by this command (range scans only). */
  alerts?: Alert[];
  packets?: Packet[];
}

export const PROMPT_USER = 'operator';
export const PROMPT_HOST = 'nmaplab';

export function newShell(clock: () => Date = () => new Date()): Shell {
  return {
    history: [],
    rules: STARTER_RULES,
    defense: noDefense(),
    lastPackets: [],
    lastStart: clock(),
    clock,
    files: {
      'scope.txt': [
        '# Rules of engagement',
        '# You may scan ONLY these targets.',
        'scanme.nmap.org        # Nmap project test host; scanning it is explicitly allowed',
        '10.10.10.0/24          # training range (simulated inside NmapLab)',
        '',
        '# scanme.nmap.org: a few scans a day is fine. No brute force, no floods.',
      ].join('\n'),
      'README': 'Type `help` for commands. Your objectives are on the right; the radar shows each probe as it flies.',
      [EVE_PATH]: '',
      [FAST_PATH]: '',
      [REF_PATH]: REFERENCE_RULES,
      ...incidentFiles(),
    },
  };
}

const HELP = `Commands
  nmap [options] <target>     run a scan (add sudo for raw-packet scans: -sS -sU -sA -sF -sN -sX -O)
  sudo nmap ...               run nmap as root
  nmap -h                     short option summary
  ls [dir]                    list files (scan results saved with -oN / -oG / -oX / -oA)
  cat <file>                  print a file
  grep [-i] [-v] [-c] <text> <f>  lines of a file containing text (also: cat f | grep text)
  history                     commands you ran
  clear                       clear the screen (or Ctrl+L)

Blue team (the sensor and the gateway of 10.10.10.0/24)
  sudo suricata -T -S local.rules         check your rules the way Suricata does
  echo '<rule>' >> local.rules            add a rule (or use the rule editor)
  sudo cp reference.rules local.rules     load the reference rule set
  tail -n 5 fast.log    cat eve.json      read the alerts (in /var/log/suricata/)
  jq -r '.alert.signature' eve.json       pick fields out of eve.json (| sort | uniq -c)
  tcpdump -nn -r capture.pcap [port N]    the packets of the last range scan
  sudo truncate -s 0 fast.log             empty a log
  sudo iptables -A INPUT -s <ip> -j DROP  block a source (-D removes, -L lists)
  sudo suricata -q 0                      run Suricata inline (IPS)`;

const NMAP_HELP = `Nmap 7.99 ( https://nmap.org )
Usage: nmap [Scan Type(s)] [Options] {target specification}
TARGET SPECIFICATION:
  Can pass hostnames, IP addresses, networks, etc.
  Ex: scanme.nmap.org, 10.10.10.0/24, 10.10.10.1-100
HOST DISCOVERY:
  -sL: List Scan - simply list targets to scan
  -sn: Ping Scan - disable port scan
  -Pn: Treat all hosts as online -- skip host discovery
  -PS/PA/PU[portlist]: TCP SYN/ACK or UDP discovery to given ports
  -PE: ICMP echo request discovery probe
  -n: Never do DNS resolution
SCAN TECHNIQUES:
  -sS/sT/sA: TCP SYN/Connect()/ACK scans
  -sU: UDP Scan
  -sN/sF/sX: TCP Null, FIN, and Xmas scans
PORT SPECIFICATION AND SCAN ORDER:
  -p <port ranges>: Only scan specified ports
    Ex: -p22; -p1-65535; -p U:53,111,137,T:21-25,80,139,8080
  -F: Fast mode - Scan fewer ports than the default scan
  --top-ports <number>: Scan <number> most common ports
SERVICE/VERSION DETECTION:
  -sV: Probe open ports to determine service/version info
  --version-intensity <level>: Set from 0 (light) to 9 (try all probes)
SCRIPT SCAN:
  -sC: equivalent to --script=default
  --script=<Lua scripts>: <Lua scripts> is a comma separated list of
           directories, script-files or script-categories
OS DETECTION:
  -O: Enable OS detection
TIMING AND PERFORMANCE:
  -T<0-5>: Set timing template (higher is faster)
OUTPUT:
  -oN/-oX/-oG <file>: Output scan in normal, XML, and Grepable format
  -oA <basename>: Output in the three major formats at once
  -v: Increase verbosity level (use -vv or more for greater effect)
  --reason: Display the reason a port is in a particular state
  --open: Only show open (or possibly open) ports
MISC:
  -A: Enable OS detection, version detection, script scanning, and traceroute
  -h: Print this help summary page.`;

function grep(text: string, args: string[]): string {
  let ci = false, inv = false;
  const rest = args.filter((a) => (a === '-i' ? ((ci = true), false) : a === '-v' ? ((inv = true), false) : true));
  const pat = rest[0] ?? '';
  const needle = ci ? pat.toLowerCase() : pat;
  return text.split('\n').filter((l) => l !== '' && (ci ? l.toLowerCase() : l).includes(needle) !== inv).join('\n');
}

const ALIASES: Record<string, string> = { 'local.rules': RULES_PATH, 'eve.json': EVE_PATH, 'fast.log': FAST_PATH, 'reference.rules': REF_PATH };

/** A path as typed → the key in sh.files (bare names of the Suricata files work from anywhere). */
function resolve(sh: Shell, name: string): string | undefined {
  if (name === RULES_PATH || name === 'local.rules' || name.endsWith('/local.rules')) return RULES_PATH;
  if (name in sh.files) return name;
  const base = name.split('/').pop()!;
  if (ALIASES[base]) return ALIASES[base];
  return Object.keys(sh.files).find((k) => k.endsWith('/' + base));
}
const read = (sh: Shell, key: string) => (key === RULES_PATH ? sh.rules : sh.files[key] ?? '');
function write(sh: Shell, key: string, text: string) {
  if (key === RULES_PATH) sh.rules = text; else sh.files[key] = text;
}
const lines = (t: string) => t.split('\n').filter((l) => l !== '');
function nArg(args: string[], def = 10): number {
  const i = args.findIndex((a) => a === '-n' || /^-\d+$/.test(a));
  if (i < 0) return def;
  const n = args[i] === '-n' ? Number(args[i + 1]) : Number(args[i].slice(1));
  return Number.isFinite(n) ? n : def;
}

/** Commands that also work as a pipe stage: they transform text. null = not a filter. */
function filterStage(t: string[], input: string): string | null {
  const [cmd, ...a] = t;
  switch (cmd) {
    case 'grep': { const c = a.includes('-c'); const r = grep(input, a.filter((x) => x !== '-c')); return c ? String(r ? r.split('\n').length : 0) : r; }
    case 'wc': return a[0] === '-l' ? String(lines(input).length) : String(input.length);
    case 'head': return lines(input).slice(0, nArg(a)).join('\n');
    case 'tail': return lines(input).slice(-nArg(a)).join('\n');
    case 'sort': {
      const l = lines(input);
      if (a.some((x) => x.includes('n'))) l.sort((x, y) => parseFloat(x) - parseFloat(y)); else l.sort();
      if (a.some((x) => x.includes('r'))) l.reverse();
      return l.join('\n');
    }
    case 'uniq': {
      const out: [string, number][] = [];
      for (const l of lines(input)) { const last = out[out.length - 1]; if (last && last[0] === l) last[1]++; else out.push([l, 1]); }
      return out.map(([l, n]) => (a.includes('-c') ? `${String(n).padStart(7)} ${l}` : l)).join('\n');
    }
    case 'jq': return jq(a, input);
    default: return null;
  }
}

/** Split on | outside quotes (jq filters contain pipes). */
function splitPipes(s: string): string[] {
  const out: string[] = [];
  let cur = '', q = '';
  for (const c of s) {
    if (q) { if (c === q) q = ''; cur += c; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === '|') { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}

const REDIRECT = /^echo\s+(?:'([^']*)'|"((?:[^"\\]|\\.)*)"|(.*?))\s*(>>?)\s*(\S+)$/;

/** Run one line. Returns what to print; `scan` is set when nmap ran. */
export function exec(sh: Shell, line: string): ShellOut {
  const trimmed = line.trim();
  if (!trimmed) return { text: '' };
  sh.history.push(trimmed);
  const red = REDIRECT.exec(trimmed);
  if (red) return echoTo(sh, red[1] ?? red[2]?.replace(/\\(.)/g, '$1') ?? red[3] ?? '', red[4] === '>>', red[5]);
  const [left, ...pipes] = splitPipes(trimmed);
  let out = execOne(sh, left);
  for (const p of pipes) {
    const t = tokenize(p);
    const r = filterStage(t, out.text);
    if (r === null) return { text: `${t[0]}: command not found` };
    out = { ...out, text: r };
  }
  return out;
}

function echoTo(sh: Shell, text: string, append: boolean, path: string): ShellOut {
  const key = resolve(sh, path) ?? path;
  if ((key.startsWith('/etc/') || key.startsWith('/var/') || key.startsWith('/usr/')) && key !== RULES_PATH) return { text: `bash: ${path}: Permission denied` };
  const prev = read(sh, key);
  write(sh, key, append ? (prev && !prev.endsWith('\n') ? prev + '\n' : prev) + text + '\n' : text + '\n');
  return { text: '' };
}

function execOne(sh: Shell, line: string): ShellOut {
  const toks = tokenize(line);
  let privileged = false;
  if (toks[0] === 'sudo') {
    privileged = true; toks.shift();
    if (!toks.length) return { text: 'usage: sudo command' };
  }
  const [cmd, ...args] = toks;
  switch (cmd) {
    case 'help': return { text: HELP };
    case 'clear': return { text: '', clear: true };
    case 'whoami': return { text: privileged ? 'root' : PROMPT_USER };
    case 'id': return { text: privileged ? 'uid=0(root) gid=0(root) groups=0(root)' : 'uid=1000(operator) gid=1000(operator) groups=1000(operator),27(sudo)' };
    case 'hostname': return { text: PROMPT_HOST };
    case 'pwd': return { text: '/home/operator' };
    case 'echo': return { text: args.join(' ') };
    case 'history': return { text: sh.history.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`).join('\n') };
    case 'ls': {
      const dir = (args.find((a) => !a.startsWith('-')) ?? '').replace(/\/$/, '');
      const keys = [...Object.keys(sh.files), RULES_PATH];
      if (!dir) return { text: keys.filter((k) => !k.startsWith('/')).sort().join('  ') };
      const inDir = keys.filter((k) => k.startsWith(dir + '/')).map((k) => k.slice(dir.length + 1)).filter((k) => !k.includes('/'));
      return { text: inDir.length ? inDir.sort().join('  ') : `ls: cannot access '${dir}': No such file or directory` };
    }
    case 'cat': {
      if (!args.length) return { text: 'cat: missing file operand' };
      return {
        text: args.map((f) => {
          const k = resolve(sh, f);
          if (k === PCAP) return 'cat: capture.pcap: binary file (read it with: tcpdump -nn -r capture.pcap)';
          return k ? read(sh, k).replace(/\n$/, '') : `cat: ${f}: No such file or directory`;
        }).join('\n'),
      };
    }
    case 'grep': case 'head': case 'tail': case 'wc': case 'jq': case 'sort': case 'uniq': {
      let file: string | undefined;
      for (let i = args.length - 1; i >= 0; i--) {
        if (!args[i].startsWith('-') && args[i - 1] !== '-n' && resolve(sh, args[i])) { file = args[i]; break; }
      }
      if (!file) {
        if (cmd === 'grep' && args.length < 2) return { text: 'usage: grep [-i] [-v] [-c] PATTERN FILE' };
        if (cmd === 'jq' && args.length < 2) return { text: 'Usage: jq [-r] [-c] <filter> <file>' };
        return { text: `${cmd}: ${args[args.length - 1] ?? ''}: No such file or directory` };
      }
      const key = resolve(sh, file)!;
      const rest = [...args]; rest.splice(args.lastIndexOf(file), 1);
      return { text: filterStage([cmd, ...rest], read(sh, key)) ?? '' };
    }
    case 'cp': {
      if (args.length !== 2) return { text: 'cp: missing destination file operand' };
      const from = resolve(sh, args[0]);
      if (!from) return { text: `cp: cannot stat '${args[0]}': No such file or directory` };
      const to = resolve(sh, args[1]) ?? args[1];
      if (to.startsWith('/') && !privileged) return { text: `cp: cannot create regular file '${to}': Permission denied` };
      write(sh, to, read(sh, from));
      return { text: '' };
    }
    case 'truncate': {
      const f = args[args.length - 1], k = f ? resolve(sh, f) : undefined;
      if (!k) return { text: 'truncate: missing file operand' };
      if (!privileged && k.startsWith('/')) return { text: `truncate: cannot open '${f}' for writing: Permission denied` };
      write(sh, k, '');
      return { text: '' };
    }
    case 'suricata': return suricata(sh, args, privileged);
    case 'iptables': return iptables(sh, args, privileged);
    case 'tcpdump': {
      const r = args.indexOf('-r');
      if (r < 0) return { text: privileged ? 'tcpdump: live capture is not available here; read the saved one: tcpdump -nn -r capture.pcap' : "tcpdump: eth0: You don't have permission to capture on that device" };
      if (args[r + 1] !== PCAP || !(PCAP in sh.files)) return { text: `tcpdump: ${args[r + 1] ?? ''}: No such file or directory` };
      const c = args.indexOf('-c');
      const count = c >= 0 ? Number(args[c + 1]) : undefined;
      const filter = args.filter((a, i) => !a.startsWith('-') && i !== r + 1 && (c < 0 || i !== c + 1));
      return { text: tcpdump(sh.lastPackets, sh.lastStart, filter, count) };
    }
    case 'systemctl': return { text: privileged ? '' : 'Failed to reload suricata.service: Interactive authentication required.' };
    case 'nano': case 'vim': case 'vi': return { text: `${cmd} is not available here. Use the rule editor, or: echo '<rule>' >> local.rules` };
    case 'man': return { text: args[0] === 'nmap' ? NMAP_HELP : `No manual entry for ${args[0] ?? ''}` };
    case 'nmap': {
      if (!args.length || args.includes('-h') || args.includes('--help')) return { text: NMAP_HELP };
      if (args.includes('-V') || args.includes('--version')) return { text: 'Nmap version 7.99 ( https://nmap.org )\nPlatform: x86_64-pc-linux-gnu' };
      const now = sh.clock();
      const scan = runNmap(args, privileged, now, sh.defense);
      Object.assign(sh.files, scan.files);
      const packets = trafficOf(scan);
      let alerts: Alert[] = [];
      if (packets.length) {
        // The sensor in front of 10.10.10.0/24 sees the scan and logs whatever the current rules match.
        alerts = evaluate(parseRules(sh.rules).rules, packets, now, { ips: sh.defense.ipsDrop });
        const add = (key: string, text: string) => { if (text) sh.files[key] = (sh.files[key] ? sh.files[key].replace(/\n?$/, '\n') : '') + text + '\n'; };
        add(EVE_PATH, eveJson(alerts));
        add(FAST_PATH, fastLog(alerts));
        sh.lastPackets = packets; sh.lastStart = now;
        sh.files[PCAP] = `pcap: ${packets.length} packets`;
      }
      return { text: scan.text, scan, nmapArgv: args, privileged, alerts, packets };
    }
    case 'ping': return { text: 'Use nmap -sn for host discovery in this lab.' };
    case undefined: return { text: '' };
    default: return { text: `${cmd}: command not found` };
  }
}

function suricata(sh: Shell, args: string[], privileged: boolean): ShellOut {
  if (args.includes('-V') || args.includes('--build-info')) return { text: `This is Suricata version ${SURICATA_VERSION} RELEASE` };
  if (args.includes('-T')) {
    const s = args.indexOf('-S');
    const file = s >= 0 ? args[s + 1] : 'local.rules';
    const key = file ? resolve(sh, file) : undefined;
    if (!key) return { text: `Error: detect: opening rule file ${file}: No such file or directory.\nError: suricata: Loading signatures failed.` };
    return { text: validateOutput(read(sh, key), key).text };
  }
  if (!privileged) return { text: 'Error: suricata: Failed to open log directory /var/log/suricata: Permission denied' };
  const q = args.indexOf('-q');
  if (q >= 0) {
    sh.defense.ipsDrop = true;
    return { text: `Notice: suricata: This is Suricata version ${SURICATA_VERSION} RELEASE running in SYSTEM mode\nInfo: nfq: binding this thread 0 to queue '${args[q + 1] ?? '0'}'\nNotice: threads: Threads created -> RX: 1 W: 4 FM: 1 FR: 1   Engine started.\n(inline IPS mode: drop rules now block matching packets)` };
  }
  if (args.includes('-i') || args.includes('--af-packet')) {
    sh.defense.ipsDrop = false;
    return { text: `Notice: suricata: This is Suricata version ${SURICATA_VERSION} RELEASE running in SYSTEM mode\nNotice: threads: Threads created -> W: 4 FM: 1 FR: 1   Engine started.\n(IDS mode: rules alert only)` };
  }
  return { text: 'suricata: use -T -S <file> to test rules, -q 0 for inline IPS, -i eth0 for IDS.' };
}

function iptables(sh: Shell, args: string[], privileged: boolean): ShellOut {
  if (!privileged) return { text: 'iptables v1.8.10 (nf_tables): Permission denied (you must be root)' };
  const s = args.indexOf('-s'), j = args.indexOf('-j');
  const src = s >= 0 ? args[s + 1] : undefined, target = j >= 0 ? args[j + 1] : undefined;
  if (args.includes('-L')) {
    const rows = sh.defense.blocked.map((ip) => `DROP       all  --  ${ip.padEnd(20)} ${args.includes('-n') ? '0.0.0.0/0' : 'anywhere'}`);
    return { text: ['Chain INPUT (policy ACCEPT)', 'target     prot opt source               destination', ...rows, '', 'Chain FORWARD (policy ACCEPT)', 'target     prot opt source               destination', '', 'Chain OUTPUT (policy ACCEPT)', 'target     prot opt source               destination'].join('\n') };
  }
  if (args.includes('-F')) { sh.defense.blocked = []; return { text: '' }; }
  const add = args.includes('-A') || args.includes('-I'), del = args.includes('-D');
  if ((add || del) && args.some((a) => a === 'INPUT' || a === 'FORWARD')) {
    if (!src || !/^\d{1,3}(\.\d{1,3}){3}(\/32)?$/.test(src)) return { text: `iptables v1.8.10 (nf_tables): host/network \`${src ?? ''}' not found\nTry \`iptables -h' or 'iptables --help' for more information.` };
    if (target !== 'DROP' && target !== 'REJECT') return { text: `iptables v1.8.10 (nf_tables): Couldn't load target \`${target ?? ''}'` };
    const ip = src.replace(/\/32$/, '');
    if (add && !sh.defense.blocked.includes(ip)) sh.defense.blocked.push(ip);
    if (del) {
      if (!sh.defense.blocked.includes(ip)) return { text: 'iptables: Bad rule (does a matching rule exist in that chain?).' };
      sh.defense.blocked = sh.defense.blocked.filter((x) => x !== ip);
    }
    return { text: '' };
  }
  return { text: "iptables v1.8.10 (nf_tables): no command specified\nTry `iptables -h' or 'iptables --help' for more information." };
}
