// The scan simulator: decides what each probe would get back from the modelled
// hosts, then prints it the way Nmap 7.99 does. Deterministic, no network.
import { ATTACKER, RANGE_NET, SCANME, hostByIp, hostByName, portTruth, type Host, type OsInfo, type Proto } from './hosts';
import { parseArgs, tokenize, type Opts, type Technique } from './parse';
import { rank, serviceName, topList } from './services';
import { runScripts, scriptError } from './nse';
import { defended, type Defense } from '../blue/response';

export const NMAP_VERSION = '7.99';

export type PortState = 'open' | 'closed' | 'filtered' | 'unfiltered' | 'open|filtered';

export interface PortResult {
  port: number;
  proto: Proto;
  state: PortState;
  reason: string;
  service: string;
  version?: string;
  scripts: [name: string, output: string][];
  /** -sV got data it could not match: the raw banner. */
  unrecognized?: string;
}

export interface HiddenGroup { state: PortState; proto: Proto; reason: string; count: number }

export interface HostResult {
  ip: string;
  label: string;
  model?: Host;
  up: boolean;
  upReason: string;
  /** Ports printed in the table. */
  ports: PortResult[];
  /** Every open port found. */
  open: PortResult[];
  hidden: HiddenGroup[];
  scanned: { tcp: number; udp: number };
  os?: OsInfo & { reliable: boolean };
  serviceInfo?: string;
}

export interface ScanEvent { at: number; ip: string; kind: 'host' | 'port'; up?: boolean; port?: number; proto?: Proto; state?: PortState }

export interface ScanResult {
  ok: boolean;
  error?: string;
  opts?: Opts;
  hosts: HostResult[];
  addresses: number;
  upCount: number;
  seconds: number;
  text: string;
  files: Record<string, string>;
  events: ScanEvent[];
}

const fail = (error: string, opts?: Opts): ScanResult => ({ ok: false, error, opts, hosts: [], addresses: 0, upCount: 0, seconds: 0, text: error, files: {}, events: [] });

export const OUT_OF_SCOPE = 'NmapLab scans only scanme.nmap.org and the training range 10.10.10.0/24.\nScanning networks you do not own, without written permission, can be illegal.';

interface Target { ip: string; model?: Host; byName?: string }

function expandTarget(t: string): Target[] | string {
  const lower = t.toLowerCase();
  const named = hostByName(lower);
  if (named) return [{ ip: named.ip, model: named, byName: named.name }];
  const cidr = /^10\.10\.10\.(\d{1,3})\/(\d{1,2})$/.exec(t);
  if (cidr) {
    const bits = +cidr[2];
    if (bits < 24) return OUT_OF_SCOPE;
    const size = 2 ** (32 - bits), base = +cidr[1] - (+cidr[1] % size);
    return Array.from({ length: size }, (_, i) => ipTarget(`${RANGE_NET}.${base + i}`));
  }
  const dash = /^10\.10\.10\.(\d{1,3})-(\d{1,3})$/.exec(t);
  if (dash) {
    const a = +dash[1], b = Math.min(255, +dash[2]);
    return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => ipTarget(`${RANGE_NET}.${a + i}`));
  }
  if (t === '10.10.10.*') return Array.from({ length: 256 }, (_, i) => ipTarget(`${RANGE_NET}.${i}`));
  if (/^10\.10\.10\.\d{1,3}$/.test(t) && +t.split('.')[3] <= 255) return [ipTarget(t)];
  if (t === SCANME.ip) return [ipTarget(t)];
  if (/^[\d.]+(\/\d+)?$/.test(t) || /^[\da-f:]+$/i.test(t)) return OUT_OF_SCOPE;
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(t)) return OUT_OF_SCOPE;
  return `Failed to resolve "${t}".`;
}
const ipTarget = (ip: string): Target => ({ ip, model: hostByIp(ip) });

/** What one probe gets back. */
export function probe(h: Host, port: number, proto: Proto, tech: Technique): { state: PortState; reason: string } {
  const { state, fw } = portTruth(h, port, proto);
  if (proto === 'udp') {
    if (fw === 'drop') return { state: 'open|filtered', reason: 'no-response' };
    if (fw === 'reject') return { state: 'filtered', reason: 'admin-prohibited' };
    return state === 'closed' ? { state: 'closed', reason: 'port-unreach' } : { state: 'open', reason: 'udp-response' };
  }
  if (fw === 'reject') return { state: 'filtered', reason: 'admin-prohibited' };
  switch (tech) {
    case 'sA':
      if (fw === 'drop' || h.stateful) return { state: 'filtered', reason: 'no-response' };
      return { state: 'unfiltered', reason: 'reset' };
    case 'sF': case 'sN': case 'sX':
      if (fw === 'drop' || h.stateful) return { state: 'open|filtered', reason: 'no-response' };
      if (!h.rfc793 || state === 'closed') return { state: 'closed', reason: 'reset' };
      return { state: 'open|filtered', reason: 'no-response' };
    default:
      if (fw === 'drop') return { state: 'filtered', reason: 'no-response' };
      if (state === 'open') return { state: 'open', reason: 'syn-ack' };
      return { state: 'closed', reason: tech === 'sT' ? 'conn-refused' : 'reset' };
  }
}

/** Host discovery. Returns the reason the host answered, or null. */
function discover(h: Host | undefined, o: Opts): string | null {
  if (!h) return null;
  const tcp = (port: number, ack: boolean) => {
    const { state, fw } = portTruth(h, port, 'tcp');
    if (fw !== 'allow') return null;
    if (ack) return h.stateful ? null : 'reset';
    if (!o.privileged) return state === 'open' ? 'syn-ack' : 'conn-refused';
    return state === 'open' ? 'syn-ack' : 'reset';
  };
  const custom = o.probes.PS || o.probes.PA || o.probes.PU || o.probes.PE;
  const tries: (() => string | null)[] = [];
  if (custom) {
    if (o.probes.PE) tries.push(() => (h.icmp ? 'echo-reply' : null));
    for (const p of o.probes.PS ?? []) tries.push(() => tcp(p, false));
    for (const p of o.probes.PA ?? []) tries.push(() => tcp(p, true));
    for (const p of o.probes.PU ?? []) tries.push(() => {
      const { state, fw } = portTruth(h, p, 'udp');
      if (fw !== 'allow') return null;
      return state === 'closed' ? 'port-unreach' : 'udp-response';
    });
  } else if (o.privileged) {
    tries.push(() => (h.icmp ? 'echo-reply' : null), () => tcp(443, false), () => tcp(80, true), () => (h.icmp ? 'timestamp-reply' : null));
  } else {
    tries.push(() => tcp(80, false), () => tcp(443, false));
  }
  for (const t of tries) { const r = t(); if (r) return r; }
  return null;
}

const TECH_NAME: Record<Technique, string> = {
  sS: 'SYN Stealth Scan', sT: 'Connect Scan', sU: 'UDP Scan', sA: 'ACK Scan', sF: 'FIN Scan', sN: 'NULL Scan', sX: 'XMAS Scan',
};

/** Which ports a technique covers on one protocol: explicit numbers, or a count of "the rest". */
function portsFor(o: Opts, proto: Proto): { explicit: number[]; extra: number; topN?: number } {
  const p = o.ports;
  if (p.kind === 'list') {
    const list = p.ports.filter((x) => !x.proto || x.proto === proto).map((x) => x.port);
    return { explicit: [...new Set(list)], extra: 0 };
  }
  const n = p.kind === 'top' ? p.n : 1000;
  const top = topList(n, proto);
  return top ? { explicit: top, extra: 0 } : { explicit: [], extra: n, topN: n };
}

function scanHost(h: Host | undefined, ip: string, techs: Technique[], o: Opts) {
  const results: PortResult[] = [];
  const counts: { tcp: number; udp: number } = { tcp: 0, udp: 0 };
  const groups = new Map<string, HiddenGroup>();
  const all: PortResult[] = [];
  const model = h ?? ({ ip, rtt: 0, hops: 0, ttl: 0, icmp: false, rfc793: true, tcpDefault: { state: 'closed', fw: 'drop' }, udpDefault: { state: 'closed', fw: 'drop' }, services: [] } as Host);
  const bump = (state: PortState, proto: Proto, reason: string, n = 1) => {
    const k = `${state}/${proto}/${reason}`;
    const g = groups.get(k) ?? { state, proto, reason, count: 0 };
    g.count += n; groups.set(k, g);
  };
  for (const tech of techs) {
    const proto: Proto = tech === 'sU' ? 'udp' : 'tcp';
    const { explicit, extra, topN } = portsFor(o, proto);
    counts[proto] += explicit.length + extra;
    const one = (port: number): PortResult => {
      const r = probe(model, port, proto, tech);
      const svc = portTruth(model, port, proto).svc;
      return { port, proto, state: r.state, reason: r.reason, service: svc?.name ?? serviceName(port, proto), scripts: [] };
    };
    for (const port of explicit) { const r = one(port); all.push(r); bump(r.state, proto, r.reason); }
    if (extra) {
      // Top-N beyond the explicit list: the host's known services inside the top N, the rest are defaults.
      const special = model.services.filter((s) => s.proto === proto && rank(s.port, proto) <= (topN ?? 1000));
      for (const s of special) { const r = one(s.port); all.push(r); bump(r.state, proto, r.reason); }
      const d = probe(model, -1, proto, tech);
      bump(d.state, proto, d.reason, extra - special.length);
    }
  }
  // Nmap prints a state only when 25 or fewer ports share it; bigger groups are summarised in "Not shown".
  const hidden: HiddenGroup[] = [];
  for (const g of groups.values()) if (g.count > 25 || (o.open && g.state !== 'open')) hidden.push(g);
  const isHidden = (r: PortResult) => hidden.some((g) => g.state === r.state && g.proto === r.proto && g.reason === r.reason);
  for (const r of all) if (!isHidden(r)) results.push(r);
  results.sort((a, b) => (a.proto === b.proto ? a.port - b.port : a.proto === 'tcp' ? -1 : 1));
  hidden.sort((a, b) => b.count - a.count);
  return { ports: results, hidden, counts, all };
}

function versionOf(h: Host, r: PortResult): void {
  const svc = portTruth(h, r.port, r.proto).svc;
  if (!svc || (r.state !== 'open' && r.state !== 'open|filtered')) return;
  if (r.state === 'open|filtered' && r.proto === 'udp') r.state = 'open';
  r.service = svc.vname ?? svc.name;
  if (svc.product) r.version = [svc.product, svc.version, svc.extra && `(${svc.extra})`].filter(Boolean).join(' ');
  else if (svc.banner) r.unrecognized = svc.banner;
}

const latency = (s: number) => `${Number(s.toPrecision(2))}s`;
const ms = (s: number) => `${(s * 1000).toFixed(2)} ms`;

function estimate(o: Opts, hosts: { h?: Host; up: boolean; scan?: ReturnType<typeof scanHost> }[], addresses: number): number {
  const mult = [1, 1, 1, 1, 0.6, 0.45][o.timing];
  const serialDelay = [300, 15, 0.4][o.timing];
  let t = o.discovery === 'sL' ? 0.05 : addresses > 1 ? 1.2 + addresses * 0.004 : 0.15;
  for (const { h, up, scan } of hosts) {
    if (!up || !scan) continue;
    const rtt = Math.max(h?.rtt ?? 0.1, 0.0005);
    const timeout = Math.max(rtt * 2, 0.1);
    let silent = 0, resetsUdp = 0, total = 0;
    for (const g of [...scan.hidden, ...scan.ports.map((p) => ({ state: p.state, proto: p.proto, reason: p.reason, count: 1 }))]) {
      total += g.count;
      if (g.reason === 'no-response') silent += g.count;
      if (g.reason === 'port-unreach') resetsUdp += g.count;
    }
    if (serialDelay !== undefined) t += total * serialDelay;
    else t += (0.3 + (total / 300) * rtt * 4 + (silent * timeout) / 40) * mult;
    t += resetsUdp * (h?.icmpRateLimit ? 1.0 : rtt * 2) * (o.timing >= 4 ? 0.8 : 1);
    const open = scan.all.filter((p) => p.state === 'open').length;
    if (o.sV) t += 5 + open * 0.6 + (scan.all.some((p) => p.unrecognized) ? 25 : 0);
    if (o.O) t += 2.1;
    if (o.sC || o.scripts.length) t += 1.5 + open * 0.4;
    if (o.traceroute) t += 0.4;
  }
  return Math.round(t * 100) / 100;
}

function fmtStart(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  const tz = Intl.DateTimeFormat('en', { timeZoneName: 'short' }).formatToParts(d).find((x) => x.type === 'timeZoneName')?.value ?? 'UTC';
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())} ${tz}`;
}
const fmtLong = (d: Date) => d.toString().slice(0, 24).replace(/^(\w+ \w+ \d+) (\d+) (.*)$/, '$1 $3 $2');

function table(rows: string[][]): string[] {
  const w = rows[0].map((_, c) => Math.max(...rows.map((r) => (r[c] ?? '').length)));
  return rows.map((r) => r.map((cell, c) => (c === r.length - 1 ? cell : cell.padEnd(w[c] + 1))).join('').trimEnd());
}

function scriptBlock(name: string, out: string, last: boolean): string[] {
  const lines = out.split('\n').map((l, i) => (i ? l.replace(/^\|[_ ]?/, '') : l));
  if (lines.length === 1) return [`${last ? '|_' : '| '}${name}: ${lines[0]}`];
  return lines.map((l, i) => (i === 0 ? `| ${name}: ${l}` : `${i === lines.length - 1 && last ? '|_' : '| '}${l}`));
}

function sfEscape(s: string) {
  return s.replace(/[ .\\]/g, (c) => (c === ' ' ? '\\x20' : '\\' + c));
}

/**
 * --badsum: TCP and UDP probes carry a wrong checksum, so every real IP stack drops them and no port answers
 * (ICMP pings are unaffected, so discovery still works). Any reply would come from a middlebox that does not check.
 * Raw packets only: a connect scan (no root) goes through the kernel, which computes the checksum itself.
 */
function badsum(o: Opts, h: Host | undefined): Host | undefined {
  if (!h || !o.badsum || !o.privileged) return h;
  return {
    ...h,
    tcpDefault: { ...h.tcpDefault, fw: 'drop' },
    udpDefault: { ...h.udpDefault, fw: 'drop' },
    services: h.services.map((s) => ({ ...s, fw: 'drop' as const })),
  };
}

/** Run one nmap command line (the part after `nmap`). */
/** `defense`: the range's firewall blocks (incident response); blocked sources get no replies from 10.10.10.0/24. */
export function runNmap(argv: string[], privileged: boolean, now = new Date(), defense?: Defense): ScanResult {
  const o = parseArgs(argv, privileged);
  if (o.errors.length) {
    const e = o.errors[0];
    if (e.startsWith('Data payload MTU')) return fail(`${e}
QUITTING!`, o);
    return fail(e.startsWith('WARNING') ? `Starting Nmap ${NMAP_VERSION} ( https://nmap.org ) at ${fmtStart(now)}\n${e}\nNmap done: 0 IP addresses (0 hosts up) scanned in 0.03 seconds` : `nmap: ${e}\nSee the output of nmap -h for a summary of options.`, o);
  }
  const tcpTechs = o.techniques.filter((t) => t !== 'sU');
  if (tcpTechs.length > 1) return fail('You specified more than one type of TCP scan.  Please choose only one of -sA, -b, -sT, -sF, -sI, -sM, -sN, -sS, -sW, and -sX\nQUITTING!', o);
  const techs: Technique[] = [...(tcpTechs.length || !o.techniques.includes('sU') ? [tcpTechs[0] ?? (privileged ? 'sS' : 'sT')] : []), ...(o.techniques.includes('sU') ? ['sU' as const] : [])];
  if (!privileged && techs.some((t) => t !== 'sT')) return fail('You requested a scan type which requires root privileges.\nQUITTING!', o);
  if (!privileged && o.O) return fail('TCP/IP fingerprinting (for OS scan) requires root privileges.\nQUITTING!', o);
  const scriptErr = scriptError(o.scripts);
  if (scriptErr) return fail(scriptErr, o);

  const targets: Target[] = [];
  for (const t of o.targets) {
    const r = expandTarget(t);
    if (typeof r === 'string') return fail(r === OUT_OF_SCOPE ? r : `Starting Nmap ${NMAP_VERSION} ( https://nmap.org ) at ${fmtStart(now)}\n${r}\nWARNING: No targets were specified, so 0 hosts scanned.\nNmap done: 0 IP addresses (0 hosts up) scanned in 0.04 seconds`, o);
    targets.push(...r.map((tg) => ({ ...tg, model: badsum(o, defended(tg.ip, tg.model, ATTACKER.ip, defense)) })));
  }

  const out: string[] = [];
  const events: ScanEvent[] = [];
  const results: HostResult[] = [];
  const name = (tg: Target) => {
    const n = tg.byName ?? (o.noDns ? undefined : tg.model?.name);
    return n ? `${n} (${tg.ip})` : tg.ip;
  };

  if (o.discovery === 'sL') {
    for (const tg of targets) out.push(`Nmap scan report for ${name(tg)}`);
    const text = [`Starting Nmap ${NMAP_VERSION} ( https://nmap.org ) at ${fmtStart(now)}`, ...out, `Nmap done: ${targets.length} IP address${targets.length === 1 ? '' : 'es'} (0 hosts up) scanned in 0.05 seconds`].join('\n');
    return { ok: true, opts: o, hosts: targets.map((tg) => ({ ip: tg.ip, label: name(tg), model: tg.model, up: false, upReason: '', ports: [], open: [], hidden: [], scanned: { tcp: 0, udp: 0 } })), addresses: targets.length, upCount: 0, seconds: 0.05, text, files: {}, events: [] };
  }

  const work = targets.map((tg) => {
    const reason = o.discovery === 'Pn' ? 'user-set' : discover(tg.model, o);
    const up = reason !== null;
    const scan = up && o.discovery !== 'sn' ? scanHost(tg.model, tg.ip, techs, o) : undefined;
    return { tg, h: tg.model, up, reason: reason ?? '', scan };
  });
  // -sV, scripts and OS detection decorate the open ports before anything is printed.
  for (const w of work) {
    if (!w.scan || !w.h) continue;
    if (o.sV) for (const r of w.scan.all) versionOf(w.h, r);
    const doScripts = o.sC || o.scripts.length > 0 || o.sV;
    if (doScripts) for (const r of w.scan.all) if (r.state === 'open') r.scripts = runScripts(w.h, r, o);
  }
  const seconds = estimate(o, work.map((w) => ({ h: w.h, up: w.up, scan: w.scan })), targets.length);
  const upCount = work.filter((w) => w.up).length;

  const startLine = `Starting Nmap ${NMAP_VERSION} ( https://nmap.org ) at ${fmtStart(now)}`;
  const body: string[] = [];
  const single = targets.length === 1;

  if (o.verbose && o.discovery !== 'sn') {
    const firstUp = work.find((w) => w.scan);
    if (firstUp) {
      for (const tech of techs) {
        const proto = tech === 'sU' ? 'udp' : 'tcp';
        body.push(`Initiating ${TECH_NAME[tech]} at ${fmtStart(now).slice(11, 16)}`);
        for (const w of work.filter((x) => x.scan)) {
          body.push(`Scanning ${name(w.tg)} [${w.scan!.counts[proto]} ports]`);
          for (const r of w.scan!.all) if (r.proto === proto && r.state === 'open') body.push(`Discovered open port ${r.port}/${proto} on ${w.tg.ip}`);
        }
        body.push(`Completed ${TECH_NAME[tech]} at ${fmtStart(now).slice(11, 16)}, ${(seconds * 0.8).toFixed(2)}s elapsed (${work.filter((x) => x.scan).reduce((n, w) => n + w.scan!.counts[proto], 0)} total ports)`);
      }
    }
  }

  let ord = 0;
  const totalEv = Math.max(1, work.length);
  for (const w of work) {
    const at = ord++ / totalEv;
    events.push({ at, ip: w.tg.ip, kind: 'host', up: w.up });
    const hr: HostResult = { ip: w.tg.ip, label: name(w.tg), model: w.h, up: w.up, upReason: w.reason, ports: [], open: [], hidden: [], scanned: { tcp: 0, udp: 0 } };
    results.push(hr);
    if (!w.up) continue;
    const h = w.h;
    body.push(`Nmap scan report for ${name(w.tg)}`);
    const lat = h && o.discovery !== 'Pn' ? ` (${latency(h.rtt)} latency)` : '';
    body.push(o.reason && w.reason !== 'user-set' ? `Host is up, received ${w.reason} ttl ${h?.ttl ?? 64}${lat}.` : `Host is up${lat}.`);
    if (w.tg.byName && h?.ipv6) body.push(`Other addresses for ${w.tg.byName} (not scanned): ${h.ipv6}`);
    if (!w.scan) continue;
    const s = w.scan;
    hr.ports = s.ports; hr.hidden = s.hidden; hr.scanned = s.counts; hr.open = s.all.filter((p) => p.state === 'open');
    for (const r of s.all) if (r.state !== 'closed' || s.all.length < 80) events.push({ at: at + (0.15 + 0.8 * (((r.port * 7919) % 997) / 997)) / totalEv, ip: w.tg.ip, kind: 'port', port: r.port, proto: r.proto, state: r.state });
    const total = s.counts.tcp + s.counts.udp;
    const notShown = s.hidden.map((g) => `${g.count} ${g.state} ${g.proto} port${g.count === 1 ? '' : 's'} (${g.reason})`).join(', ');
    if (!s.ports.length) {
      body.push(`All ${total} scanned ports on ${name(w.tg)} are in ignored states.`);
      if (notShown) body.push(`Not shown: ${notShown}`);
    } else {
      if (notShown) body.push(`Not shown: ${notShown}`);
      const head = ['PORT', 'STATE', 'SERVICE', ...(o.reason ? ['REASON'] : []), ...(o.sV ? ['VERSION'] : [])];
      const rows: string[][] = [head];
      const lines: { row: number; scripts: [string, string][] }[] = [];
      for (const r of s.ports) {
        rows.push([`${r.port}/${r.proto}`, r.state, r.service, ...(o.reason ? [`${r.reason}${r.reason === 'no-response' ? '' : ` ttl ${h?.ttl ?? 64}`}`] : []), ...(o.sV ? [r.version ?? ''] : [])]);
        lines.push({ row: rows.length - 1, scripts: r.scripts });
      }
      const printed = table(rows);
      body.push(printed[0]);
      lines.forEach((l, i) => {
        body.push(printed[i + 1]);
        l.scripts.forEach(([n, out], k) => body.push(...scriptBlock(n, out, k === l.scripts.length - 1)));
      });
      const unrec = s.ports.filter((r) => r.unrecognized);
      if (unrec.length) {
        body.push(`${unrec.length} service unrecognized despite returning data. If you know the service/version, please submit the following fingerprint at https://nmap.org/cgi-bin/submit.cgi?new-service :`);
        for (const r of unrec) {
          const b = r.unrecognized!;
          body.push(`SF-Port${r.port}-TCP:V=${NMAP_VERSION}%I=7%D=${now.getMonth() + 1}/${now.getDate()}%Time=${Math.floor(now.getTime() / 1000).toString(16).toUpperCase()}%P=x86_64-pc-linux-gnu%r(NULL,${b.length.toString(16).toUpperCase()},"${sfEscape(b)}");`);
        }
      }
    }
    if (o.O && h?.os) {
      const hasOpen = s.all.some((p) => p.state === 'open');
      const hasClosed = s.all.some((p) => p.state === 'closed') || s.hidden.some((g) => g.state === 'closed');
      if (!hasOpen) {
        body.push('Too many fingerprints match this host to give specific OS details');
      } else {
        if (!hasClosed) body.push('Warning: OSScan results may be unreliable because we could not find at least 1 open and 1 closed port');
        body.push(`Device type: ${h.os.type}`, `Running: ${h.os.running}`, `OS CPE: ${h.os.cpe}`, `OS details: ${h.os.details}`);
        hr.os = { ...h.os, reliable: hasClosed };
      }
      body.push(`Network Distance: ${h.hops} hop${h.hops === 1 ? '' : 's'}`);
    }
    if (o.sV && h) {
      const svcs = s.ports.map((r) => portTruth(h, r.port, r.proto).svc).filter((x) => x?.ostype);
      if (svcs.length) {
        const cpes = [...new Set(svcs.map((x) => x!.cpe).filter(Boolean))];
        hr.serviceInfo = `OS: ${svcs[0]!.ostype}${cpes.length ? `; CPE: ${cpes.join(', ')}` : ''}`;
        body.push(`Service Info: ${hr.serviceInfo}`);
      }
    }
    if (o.traceroute && h) {
      const viaPort = s.all.find((p) => p.state === 'open') ?? { port: 80, proto: 'tcp' };
      body.push('', `TRACEROUTE (using port ${viaPort.port}/${viaPort.proto})`, 'HOP RTT       ADDRESS');
      if (h.hops > 1) body.push(`1   0.52 ms   ${ATTACKER.gateway}`);
      if (h.hops > 2) body.push(`... 2-${h.hops - 1} (hops between here and the target are not simulated)`);
      body.push(`${String(h.hops).padEnd(4)}${ms(h.rtt).padEnd(10)}${name(w.tg)}`);
    }
    if (!single || work.indexOf(w) < work.length - 1) body.push('');
  }

  if (o.discovery !== 'sn' && single && !work[0].up) body.push('Note: Host seems down. If it is really up, but blocking our ping probes, try -Pn');
  while (body.length && body[body.length - 1] === '') body.pop();
  const tail: string[] = [];
  if (o.O || o.sV) tail.push(`${o.O && o.sV ? 'OS and Service' : o.O ? 'OS' : 'Service'} detection performed. Please report any incorrect results at https://nmap.org/submit/ .`);
  const done = `${targets.length} IP address${targets.length === 1 ? '' : 'es'} (${upCount} host${upCount === 1 ? '' : 's'} up) scanned in ${seconds.toFixed(2)} seconds`;
  const text = [startLine, ...body, ...tail, `Nmap done: ${done}`].join('\n');

  const files: Record<string, string> = {};
  const asTyped = `nmap ${argv.join(' ')}`;
  const end = new Date(now.getTime() + seconds * 1000);
  if (o.out.N) files[o.out.N] = [`# Nmap ${NMAP_VERSION} scan initiated ${fmtLong(now)} as: ${asTyped}`, ...body, ...tail, `# Nmap done at ${fmtLong(end)} -- ${done}`].join('\n') + '\n';
  if (o.out.G) files[o.out.G] = grepable(results, o, asTyped, now, end, done);
  if (o.out.X) files[o.out.X] = xml(results, o, asTyped, now, seconds, upCount, targets.length);

  return { ok: true, opts: o, hosts: results, addresses: targets.length, upCount, seconds, text, files, events: events.sort((a, b) => a.at - b.at) };
}

function grepable(hosts: HostResult[], o: Opts, cmd: string, start: Date, end: Date, done: string): string {
  const lines = [`# Nmap ${NMAP_VERSION} scan initiated ${fmtLong(start)} as: ${cmd}`];
  for (const h of hosts) {
    if (!h.up) continue;
    const lbl = `Host: ${h.ip} (${h.model?.name && !o.noDns ? h.model.name : ''})`;
    lines.push(`${lbl}\tStatus: Up`);
    if (o.discovery === 'sn') continue;
    const ports = h.ports.map((p) => `${p.port}/${p.state}/${p.proto}//${p.service}//${p.version ?? ''}/`).join(', ');
    const ign = h.hidden[0] ? `\tIgnored State: ${h.hidden[0].state} (${h.hidden[0].count})` : '';
    lines.push(`${lbl}\tPorts: ${ports}${ign}`);
  }
  lines.push(`# Nmap done at ${fmtLong(end)} -- ${done}`);
  return lines.join('\n') + '\n';
}

const xa = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function xml(hosts: HostResult[], o: Opts, cmd: string, start: Date, seconds: number, up: number, total: number): string {
  const t0 = Math.floor(start.getTime() / 1000);
  const x = ['<?xml version="1.0" encoding="UTF-8"?>', `<nmaprun scanner="nmap" args="${xa(cmd)}" start="${t0}" version="${NMAP_VERSION}" xmloutputversion="1.05">`];
  for (const h of hosts) {
    if (!h.up) continue;
    x.push('<host>', `<status state="up" reason="${h.upReason}"/>`, `<address addr="${h.ip}" addrtype="ipv4"/>`);
    if (h.model?.name) x.push(`<hostnames><hostname name="${h.model.name}" type="PTR"/></hostnames>`);
    if (o.discovery !== 'sn') {
      x.push('<ports>');
      for (const g of h.hidden) x.push(`<extraports state="${g.state}" count="${g.count}"/>`);
      for (const p of h.ports) {
        const svc = h.model ? portTruth(h.model, p.port, p.proto).svc : undefined;
        const ver = p.version && svc ? ` product="${xa(svc.product ?? '')}"${svc.version ? ` version="${xa(svc.version)}"` : ''}${svc.extra ? ` extrainfo="${xa(svc.extra)}"` : ''}` : '';
        x.push(`<port protocol="${p.proto}" portid="${p.port}"><state state="${p.state}" reason="${p.reason}"/><service name="${xa(p.service)}"${ver}/>${p.scripts.map(([n, v]) => `<script id="${n}" output="${xa(v)}"/>`).join('')}</port>`);
      }
      x.push('</ports>');
    }
    if (h.os) x.push(`<os><osmatch name="${xa(h.os.details)}" accuracy="${h.os.reliable ? 100 : 90}"/></os>`);
    x.push('</host>');
  }
  x.push(`<runstats><finished time="${t0 + Math.round(seconds)}" elapsed="${seconds.toFixed(2)}"/><hosts up="${up}" down="${total - up}" total="${total}"/></runstats>`, '</nmaprun>');
  return x.join('\n') + '\n';
}

/** Convenience for tests and objectives: run a full command line such as "sudo nmap -sV scanme.nmap.org". */
export function runLine(line: string, now?: Date, defense?: Defense): ScanResult {
  const toks = tokenize(line);
  let privileged = false;
  if (toks[0] === 'sudo') { privileged = true; toks.shift(); }
  if (toks[0] !== 'nmap') return fail(`${toks[0] ?? ''}: command not found`);
  return runNmap(toks.slice(1), privileged, now, defense);
}
