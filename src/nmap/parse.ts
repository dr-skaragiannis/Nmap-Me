// Command-line parsing for the subset of nmap the lab teaches. Pure: no I/O.
import type { Proto } from './hosts';

export type Technique = 'sS' | 'sT' | 'sU' | 'sA' | 'sF' | 'sN' | 'sX';
export type PortSpec =
  | { kind: 'default' }
  | { kind: 'top'; n: number }
  | { kind: 'list'; ports: { port: number; proto?: Proto }[]; all?: boolean };

export interface Opts {
  argv: string[];
  privileged: boolean;
  targets: string[];
  techniques: Technique[];
  /** Host discovery: default probes, -Pn (skip), -sn (ping only), -sL (list only). */
  discovery: 'default' | 'Pn' | 'sn' | 'sL';
  probes: { PS?: number[]; PA?: number[]; PU?: number[]; PE?: boolean };
  ports: PortSpec;
  sV: boolean;
  versionIntensity?: number;
  O: boolean;
  sC: boolean;
  A: boolean;
  traceroute: boolean;
  scripts: string[];
  timing: number;
  verbose: number;
  reason: boolean;
  open: boolean;
  noDns: boolean;
  out: { N?: string; X?: string; G?: string };
  /** Evasion (book ch. 10). frag: 8-byte fragments per -f (two -f: 16); mtu: --mtu value. */
  frag: number;
  mtu?: number;
  /** -D: decoy addresses in order, 'ME' marks where the real address goes; RND:n is expanded by the traffic model. */
  decoys: string[];
  /** -g / --source-port */
  sourcePort?: number;
  badsum: boolean;
  errors: string[];
}

export function parsePorts(spec: string): PortSpec | string {
  if (spec === '-') return { kind: 'list', ports: range(1, 65535), all: true };
  const ports: { port: number; proto?: Proto }[] = [];
  let proto: Proto | undefined;
  for (let part of spec.split(',')) {
    part = part.trim();
    const m = /^([TU]):(.*)$/i.exec(part);
    if (m) { proto = m[1].toUpperCase() === 'U' ? 'udp' : 'tcp'; part = m[2]; }
    if (!part) continue;
    const r = /^(\d*)-(\d*)$/.exec(part);
    if (r) {
      const a = r[1] ? +r[1] : 1, b = r[2] ? +r[2] : 65535;
      if (a < 0 || b > 65535 || a > b) return `Your port range ${a}-${b} is backwards. Did you mean ${b}-${a}?`;
      ports.push(...range(a, b).map((x) => ({ ...x, proto })));
    } else if (/^\d+$/.test(part)) {
      const n = +part;
      if (n > 65535) return 'Ports specified must be between 0 and 65535 inclusive';
      ports.push({ port: n, proto });
    } else return `Error #487: Your port specifications are illegal.  Example of proper form: "-100,200-1024,T:3000-4000,U:60000-"`;
  }
  return { kind: 'list', ports, all: ports.length === 65535 };
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => ({ port: a + i }));

/** Split a command line on spaces, keeping quoted parts together. */
export function tokenize(line: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  for (let m; (m = re.exec(line));) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

const numList = (s: string) => s.split(',').filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 65535);

/** Parse the arguments after `nmap`. `privileged` is true under sudo. */
export function parseArgs(argv: string[], privileged: boolean): Opts {
  const o: Opts = {
    argv, privileged, targets: [], techniques: [], discovery: 'default', probes: {}, ports: { kind: 'default' },
    sV: false, O: false, sC: false, A: false, traceroute: false, scripts: [], timing: 3, verbose: 0,
    reason: false, open: false, noDns: false, out: {}, frag: 0, decoys: [], badsum: false, errors: [],
  };
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    let val: string | undefined;
    // --opt=value and glued short forms: -p22, -T4, -PS443
    const eq = /^(--[\w-]+)=(.*)$/.exec(a);
    if (eq) { a = eq[1]; val = eq[2]; }
    const glued = /^-p(.+)$/.exec(a);
    if (glued) { a = '-p'; val = glued[1]; }
    if (/^-T[0-5]$/.test(a)) { o.timing = +a[2]; continue; }
    const named = /^-T(paranoid|sneaky|polite|normal|aggressive|insane)$/.exec(a);
    if (named) { o.timing = ['paranoid', 'sneaky', 'polite', 'normal', 'aggressive', 'insane'].indexOf(named[1]); continue; }
    const takeVal = () => {
      if (val !== undefined) return val;
      const v = argv[++i];
      if (v === undefined) { o.errors.push(`option '${a}' requires an argument`); return ''; }
      return v;
    };
    const probe = /^-P([SAU])([\d,]*)$/.exec(a);
    if (probe) {
      const key = ('P' + probe[1]) as 'PS' | 'PA' | 'PU';
      o.probes[key] = probe[2] ? numList(probe[2]) : [key === 'PU' ? 40125 : 80];
      continue;
    }
    switch (a) {
      case '-sS': case '-sT': case '-sU': case '-sA': case '-sF': case '-sN': case '-sX':
        o.techniques.push(a.slice(1) as Technique); break;
      case '-sn': o.discovery = 'sn'; break;
      case '-sP': o.discovery = 'sn'; break;
      case '-sL': o.discovery = 'sL'; break;
      case '-Pn': case '-P0': o.discovery = 'Pn'; break;
      case '-PE': o.probes.PE = true; break;
      case '-sV': o.sV = true; break;
      case '-O': o.O = true; break;
      case '-sC': o.sC = true; break;
      case '-A': o.A = true; o.sV = true; o.O = true; o.sC = true; o.traceroute = true; break;
      case '--traceroute': o.traceroute = true; break;
      case '-F': o.ports = { kind: 'top', n: 100 }; break;
      case '-v': o.verbose += 1; break;
      case '-vv': o.verbose += 2; break;
      case '--reason': o.reason = true; break;
      case '--open': o.open = true; break;
      case '-n': o.noDns = true; break;
      case '-p': {
        const p = parsePorts(takeVal());
        if (typeof p === 'string') o.errors.push(p); else o.ports = p;
        break;
      }
      case '--top-ports': {
        const n = Number(takeVal());
        if (!Number.isInteger(n) || n < 1) o.errors.push('--top-ports should be an integer 1 or greater');
        else o.ports = { kind: 'top', n: Math.min(n, 65535) };
        break;
      }
      case '--script': o.scripts.push(...takeVal().split(',').filter(Boolean)); break;
      case '--version-intensity': o.versionIntensity = Number(takeVal()); o.sV = true; break;
      case '-oN': o.out.N = takeVal(); break;
      case '-oX': o.out.X = takeVal(); break;
      case '-oG': o.out.G = takeVal(); break;
      case '-oA': { const b = takeVal(); o.out = { N: `${b}.nmap`, X: `${b}.xml`, G: `${b}.gnmap` }; break; }
      // Rate and retry controls: accepted and validated; the simulator's timing model ignores them.
      case '--max-rate': case '--min-rate': case '--max-retries': case '--host-timeout': case '--scan-delay': case '--max-parallelism': {
        const v = takeVal();
        if (!/^\d+(\.\d+)?(ms|s|m|h)?$/.test(v)) o.errors.push(`${a} needs a number, e.g. ${a} 50`);
        break;
      }
      // Firewall evasion: only raw-packet scans (root) use them; a connect scan ignores them, as the real nmap does.
      case '-f': o.frag += 1; break;
      case '-ff': o.frag += 2; break;
      case '--mtu': {
        const n = Number(takeVal());
        if (!Number.isInteger(n) || n <= 0 || n % 8) o.errors.push('Data payload MTU must be >0 and multiple of 8');
        else o.mtu = n;
        break;
      }
      case '-D': {
        const list = takeVal().split(',').filter(Boolean);
        for (const d of list) {
          if (!/^(ME|RND(:\d{1,2})?|\d{1,3}(\.\d{1,3}){3})$/i.test(d)) { o.errors.push(`Failed to resolve decoy host "${d}"`); break; }
        }
        o.decoys = list.map((d) => (/^me$/i.test(d) ? 'ME' : d.toUpperCase().startsWith('RND') ? d.toUpperCase() : d));
        break;
      }
      case '-g': case '--source-port': {
        const n = Number(takeVal());
        if (!Number.isInteger(n) || n < 0 || n > 65535) o.errors.push('-g/--source-port requires a parameter between 0 and 65535');
        else o.sourcePort = n;
        break;
      }
      case '--badsum': o.badsum = true; break;
      case '--packet-trace': case '--send-ip': case '--send-eth': case '-d': break;
      case '-6': o.errors.push('IPv6 scans (-6) are not simulated in NmapLab. Try it from Kali: sudo nmap -6 scanme.nmap.org'); break;
      default:
        if (a.startsWith('-')) o.errors.push(`unrecognized option '${a}'`);
        else o.targets.push(a);
    }
  }
  if (!o.targets.length && !o.errors.length) o.errors.push('WARNING: No targets were specified, so 0 hosts scanned.');
  return o;
}
