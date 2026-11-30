// A teaching subset of Suricata: rule parsing with suricata -T style errors,
// matching against the simulator's packets, detection_filter / threshold, and
// eve.json / fast.log output in the real formats. Pure and deterministic.
import type { Packet } from './traffic';

export const SURICATA_VERSION = '7.0.10';
export const RULES_PATH = '/etc/suricata/rules/local.rules';

type IpMatch = (ip: string) => boolean;
type PortMatch = (port: number) => boolean;

export interface Content { pattern: string; nocase: boolean; buffer: 'payload' | 'http.user_agent' | 'http.uri' | 'http.method' | 'http.header'; negated: boolean }
export interface FlagSpec { set: string; mod: '' | '+' | '*' | '!'; ignore: string; raw: string }
export interface Counter { track: 'by_src' | 'by_dst'; count: number; seconds: number }

export interface Rule {
  raw: string;
  line: number;
  action: 'alert' | 'drop' | 'reject' | 'pass';
  proto: 'tcp' | 'udp' | 'icmp' | 'ip' | 'http';
  src: string; sport: string; dir: '->' | '<>'; dst: string; dport: string;
  msg: string;
  sid: number;
  rev: number;
  classtype?: string;
  priority?: number;
  flags?: FlagSpec;
  contents: Content[];
  itype?: string;
  icode?: string;
  dsize?: string;
  flow: string[];
  detectionFilter?: Counter;
  threshold?: Counter & { type: 'limit' | 'threshold' | 'both' };
  /** Compiled header matchers. */
  m: { src: IpMatch; sport: PortMatch; dst: IpMatch; dport: PortMatch };
}

export interface RuleError { line: number; message: string }

/** classtype → [description, default priority], from Suricata's classification.config. */
export const CLASSTYPES: Record<string, [string, number]> = {
  'attempted-recon': ['Attempted Information Leak', 2],
  'network-scan': ['Detection of a Network Scan', 3],
  'successful-recon-limited': ['Information Leak', 2],
  'web-application-attack': ['Web Application Attack', 1],
  'web-application-activity': ['access to a potentially vulnerable web application', 2],
  'misc-activity': ['Misc activity', 3],
  'misc-attack': ['Misc Attack', 2],
  'bad-unknown': ['Potentially Bad Traffic', 2],
  'policy-violation': ['Potential Corporate Privacy Violation', 1],
  'not-suspicious': ['Not Suspicious Traffic', 3],
  'unknown': ['Unknown Traffic', 3],
  'protocol-command-decode': ['Generic Protocol Command Decode', 3],
  'attempted-admin': ['Attempted Administrator Privilege Gain', 1],
  'trojan-activity': ['A Network Trojan was detected', 1],
};

// ---------- addresses and ports ----------
const HOME = (ip: string) => ip.startsWith('10.10.10.');
const ipNum = (ip: string) => ip.split('.').reduce((n, o) => n * 256 + Number(o), 0);

function parseAddr(spec: string): IpMatch | string {
  const s = spec.trim();
  if (s === 'any') return () => true;
  if (s.startsWith('!')) { const inner = parseAddr(s.slice(1)); return typeof inner === 'string' ? inner : (ip) => !inner(ip); }
  if (s.startsWith('[') && s.endsWith(']')) {
    const parts = splitTop(s.slice(1, -1));
    const pos: IpMatch[] = [], neg: IpMatch[] = [];
    for (const p of parts) {
      const m = parseAddr(p.replace(/^!/, ''));
      if (typeof m === 'string') return m;
      (p.trim().startsWith('!') ? neg : pos).push(m);
    }
    return (ip) => (pos.length ? pos.some((f) => f(ip)) : true) && !neg.some((f) => f(ip));
  }
  if (s === '$HOME_NET' || s === '$HTTP_SERVERS' || s === '$SQL_SERVERS' || s === '$DNS_SERVERS' || s === '$SMTP_SERVERS') return HOME;
  if (s === '$EXTERNAL_NET') return (ip) => !HOME(ip);
  if (s.startsWith('$')) return `Variable "${s}" is not defined in configuration`;
  const cidr = /^(\d{1,3}(?:\.\d{1,3}){3})(?:\/(\d{1,2}))?$/.exec(s);
  if (cidr && cidr[1].split('.').every((o) => +o <= 255)) {
    const bits = cidr[2] === undefined ? 32 : +cidr[2];
    if (bits > 32) return `failed to parse address "${s}"`;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0, net = (ipNum(cidr[1]) & mask) >>> 0;
    return (ip) => /^\d/.test(ip) && ((ipNum(ip) & mask) >>> 0) === net;
  }
  return `failed to parse address "${s}"`;
}

function parsePort(spec: string): PortMatch | string {
  const s = spec.trim();
  if (s === 'any') return () => true;
  if (s.startsWith('!')) { const inner = parsePort(s.slice(1)); return typeof inner === 'string' ? inner : (p) => !inner(p); }
  if (s.startsWith('[') && s.endsWith(']')) {
    const parts = splitTop(s.slice(1, -1));
    const pos: PortMatch[] = [], neg: PortMatch[] = [];
    for (const p of parts) {
      const m = parsePort(p.replace(/^!/, ''));
      if (typeof m === 'string') return m;
      (p.trim().startsWith('!') ? neg : pos).push(m);
    }
    return (port) => (pos.length ? pos.some((f) => f(port)) : true) && !neg.some((f) => f(port));
  }
  if (s === '$HTTP_PORTS') return (p) => p === 80 || p === 8080;
  if (s === '$SSH_PORTS') return (p) => p === 22;
  if (s.startsWith('$')) return `Variable "${s}" is not defined in configuration`;
  const r = /^(\d*):(\d*)$/.exec(s);
  if (r && (r[1] || r[2])) {
    const a = r[1] ? +r[1] : 0, b = r[2] ? +r[2] : 65535;
    if (a > 65535 || b > 65535 || a > b) return `failed to parse port "${s}"`;
    return (p) => p >= a && p <= b;
  }
  if (/^\d+$/.test(s) && +s <= 65535) return (p) => p === +s;
  return `failed to parse port "${s}"`;
}

/** Split a list on commas that are not inside brackets. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const c of s) {
    if (c === '[') depth++;
    if (c === ']') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// ---------- options ----------
/** Split "a:b; c:"x;y"; d;" into options, honouring quotes and backslash escapes. */
function splitOptions(body: string): { opts: string[]; terminated: boolean } {
  const opts: string[] = [];
  let cur = '', q = false, esc = false;
  for (const c of body) {
    if (esc) { cur += c; esc = false; continue; }
    if (c === '\\') { cur += c; esc = true; continue; }
    if (c === '"') q = !q;
    if (c === ';' && !q) { if (cur.trim()) opts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  return { opts, terminated: !cur.trim() };
}

function unquote(v: string): string | undefined {
  const m = /^"(.*)"$/s.exec(v.trim());
  return m ? m[1].replace(/\\(["\\;:])/g, '$1') : undefined;
}

/** content:"abc|0d 0a|def" → the bytes as a string. */
function decodeContent(s: string): string | null {
  let out = '';
  const parts = s.split('|');
  if (parts.length % 2 === 0) return null;
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) { out += parts[i]; continue; }
    const hex = parts[i].replace(/\s+/g, '');
    if (!/^([0-9a-f]{2})*$/i.test(hex)) return null;
    for (let j = 0; j < hex.length; j += 2) out += String.fromCharCode(parseInt(hex.slice(j, j + 2), 16));
  }
  return out;
}

const FLAG_LETTERS = 'FSRPAUCE';
const IGNORED_KEYWORDS = new Set(['reference', 'metadata', 'fast_pattern', 'depth', 'offset', 'distance', 'within', 'target', 'gid', 'noalert', 'app-layer-event']);
const STICKY = new Set(['http.user_agent', 'http.uri', 'http.method', 'http.header']);
const MODIFIERS: Record<string, Content['buffer']> = { http_user_agent: 'http.user_agent', http_uri: 'http.uri', http_method: 'http.method', http_header: 'http.header' };

function parseCounter(v: string, withType: boolean): (Counter & { type?: string }) | string {
  const kv: Record<string, string> = {};
  for (const part of v.split(',')) {
    const [k, ...rest] = part.trim().split(/\s+/);
    kv[k] = rest.join(' ');
  }
  const track = kv.track, count = Number(kv.count), seconds = Number(kv.seconds);
  if (track !== 'by_src' && track !== 'by_dst') return `"track" must be by_src or by_dst`;
  if (!Number.isInteger(count) || count < 1 || !Number.isInteger(seconds) || seconds < 1) return '"count" and "seconds" must be positive integers';
  if (withType && !['limit', 'threshold', 'both'].includes(kv.type)) return '"type" must be limit, threshold or both';
  return { track, count, seconds, ...(withType ? { type: kv.type } : {}) };
}

function parseFlags(v: string): FlagSpec | string {
  const [main, ignore = ''] = v.trim().split(',');
  let mod: FlagSpec['mod'] = '';
  let set = main.trim();
  if (/^[+*!]/.test(set)) { mod = set[0] as FlagSpec['mod']; set = set.slice(1); }
  else if (/[+*!]$/.test(set)) { mod = set[set.length - 1] as FlagSpec['mod']; set = set.slice(0, -1); }
  set = set.toUpperCase();
  if (set !== '0') for (const c of set) if (!FLAG_LETTERS.includes(c) && c !== '1' && c !== '2') return `invalid flag "${c}" in "flags:${v}"`;
  for (const c of ignore.trim().toUpperCase()) if (!FLAG_LETTERS.includes(c) && c !== '1' && c !== '2') return `invalid flag "${c}" in "flags:${v}"`;
  return { set: set === '0' ? '' : set.replace(/1/g, 'C').replace(/2/g, 'E'), mod, ignore: ignore.trim().toUpperCase(), raw: v.trim() };
}

const HEADER = /^(\S+)\s+(\S+)\s+(\[[^\]]*\]|\S+)\s+(\[[^\]]*\]|\S+)\s+(\S+)\s+(\[[^\]]*\]|\S+)\s+(\[[^\]]*\]|\S+)\s*\((.*)\)\s*$/s;

function parseRule(raw: string, line: number): Rule | string {
  const m = HEADER.exec(raw.trim());
  if (!m) return raw.includes('(') ? 'no rule options.' : `signature "${raw.trim()}" is not a valid rule`;
  const [, action, proto, src, sport, dir, dst, dport, body] = m;
  if (!['alert', 'drop', 'reject', 'pass'].includes(action)) return `"${action}" is not a valid action`;
  if (!['tcp', 'udp', 'icmp', 'ip', 'http'].includes(proto)) return `protocol "${proto}" cannot be used in a signature`;
  if (dir !== '->' && dir !== '<>') return `"${dir}" is not a valid direction modifier, "->" and "<>" are supported.`;
  const ms = parseAddr(src), md = parseAddr(dst), ps = parsePort(sport), pd = parsePort(dport);
  for (const x of [ms, md, ps, pd]) if (typeof x === 'string') return x;
  const { opts, terminated } = splitOptions(body);
  if (!terminated) return 'no terminating ";" found';
  const r: Rule = {
    raw: raw.trim(), line, action: action as Rule['action'], proto: proto as Rule['proto'], src, sport, dir: dir as Rule['dir'], dst, dport,
    msg: '', sid: 0, rev: 0, contents: [], flow: [],
    m: { src: ms as IpMatch, sport: ps as PortMatch, dst: md as IpMatch, dport: pd as PortMatch },
  };
  let sticky: Content['buffer'] = 'payload';
  for (const o of opts) {
    const i = o.indexOf(':');
    const key = (i < 0 ? o : o.slice(0, i)).trim();
    const val = i < 0 ? '' : o.slice(i + 1).trim();
    switch (key) {
      case 'msg': { const s = unquote(val); if (s === undefined) return 'msg string not properly quoted'; r.msg = s; break; }
      case 'sid': if (!/^\d+$/.test(val) || +val === 0) return `invalid sid "${val}"`; r.sid = +val; break;
      case 'rev': if (!/^\d+$/.test(val)) return `invalid rev "${val}"`; r.rev = +val; break;
      case 'classtype': if (!CLASSTYPES[val]) return `unknown classtype "${val}"`; r.classtype = val; break;
      case 'priority': if (!/^\d+$/.test(val) || +val < 1 || +val > 255) return `invalid priority "${val}"`; r.priority = +val; break;
      case 'flags': {
        if (r.proto !== 'tcp' && r.proto !== 'ip') return 'flags keyword can only be used in a tcp signature';
        const f = parseFlags(val); if (typeof f === 'string') return f; r.flags = f; break;
      }
      case 'content': {
        const neg = val.startsWith('!');
        const s = unquote(neg ? val.slice(1) : val);
        if (s === undefined) return `content "${val}" is not properly quoted`;
        const bytes = decodeContent(s);
        if (bytes === null || bytes === '') return `invalid content "${s}"`;
        r.contents.push({ pattern: bytes, nocase: false, buffer: sticky, negated: neg });
        break;
      }
      case 'nocase':
        if (!r.contents.length) return '"nocase" needs a preceding content option';
        r.contents[r.contents.length - 1].nocase = true; break;
      case 'itype': case 'icode':
        if (r.proto !== 'icmp' && r.proto !== 'ip') return `${key} keyword can only be used in an icmp signature`;
        if (!/^(<|>)?\d+$|^\d+<>\d+$/.test(val)) return `invalid ${key} "${val}"`;
        r[key] = val; break;
      case 'dsize': if (!/^(<|>)?\d+$|^\d+<>\d+$/.test(val)) return `invalid dsize "${val}"`; r.dsize = val; break;
      case 'flow': {
        const parts = val.split(',').map((x) => x.trim());
        for (const p of parts) if (!['to_server', 'to_client', 'from_server', 'from_client', 'established', 'not_established', 'stateless'].includes(p)) return `invalid flow option "${p}"`;
        r.flow = parts; break;
      }
      case 'detection_filter': { const c = parseCounter(val, false); if (typeof c === 'string') return `detection_filter: ${c}`; r.detectionFilter = c; break; }
      case 'threshold': { const c = parseCounter(val, true); if (typeof c === 'string') return `threshold: ${c}`; r.threshold = c as Rule['threshold']; break; }
      default:
        if (STICKY.has(key)) { sticky = key as Content['buffer']; break; }
        if (MODIFIERS[key]) {
          if (!r.contents.length) return `"${key}" needs a preceding content option`;
          r.contents[r.contents.length - 1].buffer = MODIFIERS[key]; break;
        }
        if (IGNORED_KEYWORDS.has(key)) break;
        return `unknown rule keyword '${key}'.`;
    }
  }
  if (!r.sid) return 'Signature missing required value "sid".';
  if (r.detectionFilter && r.threshold) return 'detection_filter and threshold cannot be used in the same signature';
  return r;
}

/** Parse a rules file. Lines starting with # are comments; a trailing backslash continues a rule. */
export function parseRules(text: string): { rules: Rule[]; errors: RuleError[] } {
  const rules: Rule[] = [], errors: RuleError[] = [];
  const lines = text.split('\n');
  const sids = new Map<number, number>();
  for (let i = 0; i < lines.length; i++) {
    let raw = lines[i];
    const start = i + 1;
    while (/\\\s*$/.test(raw) && i + 1 < lines.length) raw = raw.replace(/\\\s*$/, ' ') + lines[++i];
    const t = raw.trim();
    if (!t || t.startsWith('#')) continue;
    const r = parseRule(t, start);
    if (typeof r === 'string') { errors.push({ line: start, message: r }); continue; }
    if (sids.has(r.sid)) { errors.push({ line: start, message: `Duplicate signature "${r.sid}"` }); continue; }
    sids.set(r.sid, start);
    rules.push(r);
  }
  return { rules, errors };
}

/** What `suricata -T -S <file>` prints. */
export function validateOutput(text: string, file = RULES_PATH): { ok: boolean; text: string } {
  const { rules, errors } = parseRules(text);
  const lines = [`Notice: suricata: This is Suricata version ${SURICATA_VERSION} RELEASE running in SYSTEM mode`];
  const raws = text.split('\n');
  for (const e of errors) {
    lines.push(`Error: detect-parse: ${e.message}`);
    lines.push(`Error: detect: error parsing signature "${(raws[e.line - 1] ?? '').trim()}" from file ${file} at line ${e.line}`);
  }
  lines.push(`Info: detect: 1 rule files processed. ${rules.length} rules successfully loaded, ${errors.length} rules failed, 0`);
  lines.push(errors.length ? 'Error: suricata: Loading signatures failed.' : 'Notice: suricata: Configuration provided was successfully loaded. Exiting.');
  return { ok: !errors.length, text: lines.join('\n') };
}

// ---------- matching ----------
const flagSet = (f: string | undefined) => new Set((f ?? '').toUpperCase().split('').filter((c) => 'FSRPAUCE'.includes(c)));

export function flagsMatch(spec: FlagSpec, pktFlags: string | undefined): boolean {
  const have = flagSet(pktFlags);
  for (const c of spec.ignore) have.delete(c);
  const want = new Set(spec.set.split('').filter(Boolean));
  const all = [...want].every((c) => have.has(c));
  switch (spec.mod) {
    case '+': return all;
    case '*': return want.size === 0 ? have.size === 0 : [...want].some((c) => have.has(c));
    case '!': return !all || (want.size === 0 && have.size > 0);
    default: return all && have.size === want.size;
  }
}

function numCmp(spec: string, n: number): boolean {
  const range = /^(\d+)<>(\d+)$/.exec(spec);
  if (range) return n > +range[1] && n < +range[2];
  if (spec.startsWith('<')) return n < +spec.slice(1);
  if (spec.startsWith('>')) return n > +spec.slice(1);
  return n === +spec;
}

/** The part of the payload a content match looks at. */
function buffer(p: Packet, b: Content['buffer']): string | null {
  const pay = p.payload ?? '';
  if (b === 'payload') return pay;
  const req = /^(GET|POST|HEAD|PUT|DELETE|OPTIONS) (\S+) HTTP\/1\.[01]\r\n([\s\S]*?)\r\n\r\n/.exec(pay);
  if (!req) return null;
  if (b === 'http.method') return req[1];
  if (b === 'http.uri') return req[2];
  if (b === 'http.header') return req[3] + '\r\n';
  return /^User-Agent: (.*)$/im.exec(req[3])?.[1]?.trim() ?? null;
}

function protoMatch(r: Rule, p: Packet): boolean {
  if (r.proto === 'ip') return true;
  if (r.proto === 'http') return p.proto === 'TCP' && /^(GET|POST|HEAD|PUT|DELETE|OPTIONS|HTTP\/1\.)/.test(p.payload ?? '');
  return r.proto.toUpperCase() === p.proto;
}

function headerMatch(r: Rule, p: Packet): boolean {
  const fwd = r.m.src(p.src) && r.m.dst(p.dst) && (p.proto === 'ICMP' || (r.m.sport(p.sport) && r.m.dport(p.dport)));
  if (fwd) return true;
  if (r.dir !== '<>') return false;
  return r.m.src(p.dst) && r.m.dst(p.src) && (p.proto === 'ICMP' || (r.m.sport(p.dport) && r.m.dport(p.sport)));
}

export function ruleMatches(r: Rule, p: Packet): boolean {
  if (!protoMatch(r, p) || !headerMatch(r, p)) return false;
  if (r.flags && (p.proto !== 'TCP' || !flagsMatch(r.flags, p.flags))) return false;
  if (r.itype !== undefined && (p.proto !== 'ICMP' || !numCmp(r.itype, p.icmp!.type))) return false;
  if (r.icode !== undefined && (p.proto !== 'ICMP' || !numCmp(r.icode, p.icmp!.code))) return false;
  if (r.dsize !== undefined && !numCmp(r.dsize, (p.payload ?? '').length)) return false;
  for (const f of r.flow) {
    // The attacker always starts the flows, so "to_server" is the outbound direction.
    if ((f === 'to_server' || f === 'from_client') && p.dir !== 'out') return false;
    if ((f === 'to_client' || f === 'from_server') && p.dir !== 'in') return false;
    if (f === 'established' && !(p.proto === 'TCP' && /A/.test(p.flags ?? '') && !/S/.test(p.flags ?? ''))) return false;
    if (f === 'not_established' && p.proto === 'TCP' && /A/.test(p.flags ?? '') && !/S/.test(p.flags ?? '')) return false;
  }
  for (const c of r.contents) {
    const b = buffer(p, c.buffer);
    if (b === null) { if (!c.negated) return false; continue; }
    const found = c.nocase ? b.toLowerCase().includes(c.pattern.toLowerCase()) : b.includes(c.pattern);
    if (found === c.negated) return false;
  }
  return true;
}

export interface Alert {
  t: number;
  /** eve.json timestamp, e.g. 2026-11-30T09:41:00.012345+0200 */
  ts: string;
  flow_id: number;
  rule: Rule;
  pkt: Packet;
  /** allowed, or blocked when a drop/reject rule fires with Suricata inline (IPS). */
  action: 'allowed' | 'blocked';
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
function stamp(start: Date, t: number): { iso: string; fast: string } {
  const d = new Date(start.getTime() + Math.floor(t * 1000));
  const us = pad(Math.round((t * 1e6) % 1e6) % 1e6, 6);
  const off = -d.getTimezoneOffset();
  const tz = `${off >= 0 ? '+' : '-'}${pad(Math.floor(Math.abs(off) / 60))}${pad(Math.abs(off) % 60)}`;
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return { iso: `${date}T${time}.${us}${tz}`, fast: `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}-${time}.${us}` };
}

/** Same id for both directions of one 5-tuple, like Suricata's flow_id. */
export function flowId(p: Packet): number {
  const a = `${p.src}:${p.sport}`, b = `${p.dst}:${p.dport}`;
  const key = `${p.proto}|${a < b ? a + '|' + b : b + '|' + a}`;
  let h = 1469598103934665n;
  for (const c of key) h = ((h ^ BigInt(c.charCodeAt(0))) * 1099511628211n) & 0x1fffffffffffffn;
  return Number(h);
}

/**
 * Run the rules over the packets in time order. pass rules silence a packet;
 * detection_filter alerts on every match after `count` within `seconds` (window
 * from the first match); threshold limit/threshold/both as in Suricata.
 */
export function evaluate(rules: Rule[], packets: Packet[], start: Date, opts: { ips?: boolean } = {}): Alert[] {
  const alerts: Alert[] = [];
  const state = new Map<string, { first: number; count: number; fired: boolean }>();
  for (const p of packets) {
    const hits = rules.filter((r) => ruleMatches(r, p));
    if (!hits.length || hits.some((r) => r.action === 'pass')) continue;
    for (const r of hits) {
      const c = r.detectionFilter ?? r.threshold;
      if (c) {
        const key = `${r.sid}|${c.track === 'by_src' ? p.src : p.dst}`;
        let s = state.get(key);
        if (!s || p.t - s.first >= c.seconds) { s = { first: p.t, count: 0, fired: false }; state.set(key, s); }
        s.count++;
        if (r.detectionFilter) { if (s.count <= c.count) continue; }
        else {
          const type = r.threshold!.type;
          if (type === 'limit' && s.count > c.count) continue;
          if (type === 'threshold') { if (s.count < c.count) continue; s.first = p.t; s.count = 0; }
          if (type === 'both') { if (s.count < c.count || s.fired) continue; s.fired = true; }
        }
      }
      const { iso } = stamp(start, p.t);
      alerts.push({ t: p.t, ts: iso, flow_id: flowId(p), rule: r, pkt: p, action: opts.ips && (r.action === 'drop' || r.action === 'reject') ? 'blocked' : 'allowed' });
    }
  }
  return alerts;
}

const category = (r: Rule) => (r.classtype ? CLASSTYPES[r.classtype][0] : '');
const severity = (r: Rule) => r.priority ?? (r.classtype ? CLASSTYPES[r.classtype][1] : 3);

/** One eve.json alert per line, in Suricata's field order. */
export function eveJson(alerts: Alert[]): string {
  return alerts.map((a) => {
    const p = a.pkt;
    const ev: Record<string, unknown> = { timestamp: a.ts, flow_id: a.flow_id, in_iface: 'eth0', event_type: 'alert', src_ip: p.src };
    if (p.proto !== 'ICMP') ev.src_port = p.sport;
    ev.dest_ip = p.dst;
    if (p.proto !== 'ICMP') ev.dest_port = p.dport;
    ev.proto = p.proto;
    if (p.proto === 'ICMP') { ev.icmp_type = p.icmp!.type; ev.icmp_code = p.icmp!.code; }
    ev.alert = { action: a.action, gid: 1, signature_id: a.rule.sid, rev: a.rule.rev, signature: a.rule.msg, category: category(a.rule), severity: severity(a.rule) };
    if (/^(GET|POST|HEAD) /.test(p.payload ?? '')) {
      ev.app_proto = 'http';
      const ua = /^User-Agent: (.*)$/im.exec(p.payload!)?.[1]?.trim();
      ev.http = { hostname: p.dst, url: /^\S+ (\S+)/.exec(p.payload!)![1], http_method: /^\S+/.exec(p.payload!)![0], protocol: 'HTTP/1.1', ...(ua ? { http_user_agent: ua } : {}) };
    }
    return JSON.stringify(ev);
  }).join('\n');
}

/** fast.log: one line per alert. */
export function fastLog(alerts: Alert[], start?: Date): string {
  return alerts.map((a) => {
    const p = a.pkt, r = a.rule;
    const when = start ? stamp(start, a.t).fast : isoToFast(a.ts);
    const ends = p.proto === 'ICMP' ? `${p.src} -> ${p.dst}` : `${p.src}:${p.sport} -> ${p.dst}:${p.dport}`;
    const drop = a.action === 'blocked' ? '[Drop] ' : '';
    return `${when}  ${drop}[**] [1:${r.sid}:${r.rev}] ${r.msg} [**] [Classification: ${category(r) || 'Unknown Classtype'}] [Priority: ${severity(r)}] {${p.proto}} ${ends}`;
  }).join('\n');
}
const isoToFast = (iso: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)T([\d:.]+)/.exec(iso)!; return `${m[2]}/${m[3]}/${m[1]}-${m[4]}`; };

/** A teaching rule set for the training range: one rule per scan behaviour. */
export const REFERENCE_RULES = `# NmapLab reference rules: /etc/suricata/rules/local.rules
# One rule per scan behaviour. Local sids start at 1000001.

# Many bare SYNs from one source: a SYN (or connect) port scan.
alert tcp $EXTERNAL_NET any -> $HOME_NET any (msg:"NMAPLAB SYN port scan"; flow:to_server; flags:S,CE; detection_filter:track by_src, count 20, seconds 10; classtype:attempted-recon; sid:1000001; rev:1;)

# TCP with no flags at all never happens in real traffic: NULL scan (-sN).
alert tcp $EXTERNAL_NET any -> $HOME_NET any (msg:"NMAPLAB NULL scan"; flags:0; classtype:attempted-recon; sid:1000002; rev:1;)

# FIN+PSH+URG lit like a Christmas tree: Xmas scan (-sX).
alert tcp $EXTERNAL_NET any -> $HOME_NET any (msg:"NMAPLAB Xmas scan"; flags:FPU; classtype:attempted-recon; sid:1000003; rev:1;)

# A lone FIN without an open connection: FIN scan (-sF).
alert tcp $EXTERNAL_NET any -> $HOME_NET any (msg:"NMAPLAB FIN scan"; flags:F; flow:stateless; classtype:attempted-recon; sid:1000004; rev:1;)

# Echo requests to many addresses: ping sweep (-sn).
alert icmp $EXTERNAL_NET any -> $HOME_NET any (msg:"NMAPLAB ICMP ping sweep"; itype:8; detection_filter:track by_src, count 10, seconds 10; classtype:network-scan; sid:1000005; rev:1;)

# Many UDP datagrams from one source: UDP scan (-sU).
alert udp $EXTERNAL_NET any -> $HOME_NET any (msg:"NMAPLAB UDP port scan"; detection_filter:track by_src, count 20, seconds 30; classtype:attempted-recon; sid:1000006; rev:1;)

# The Nmap Scripting Engine announces itself in the User-Agent (like ET SCAN 2009358).
alert http $EXTERNAL_NET any -> $HOME_NET any (msg:"NMAPLAB Nmap Scripting Engine User-Agent"; flow:established,to_server; http.user_agent; content:"Nmap Scripting Engine"; nocase; classtype:web-application-attack; sid:1000007; rev:1;)

# Nobody legitimate talks to the vault's hidden control port.
alert tcp $EXTERNAL_NET any -> 10.10.10.66 47823 (msg:"NMAPLAB Connection to vault ghost port 47823"; flags:S; classtype:policy-violation; sid:1000008; rev:1;)
`;

/** The starter local.rules every shell begins with. */
export const STARTER_RULES = `# /etc/suricata/rules/local.rules
# Your rules for the training range ($HOME_NET = 10.10.10.0/24).
# Format: action proto src sport -> dst dport (option:value; ...; sid:N; rev:N;)
# Check them with: sudo suricata -T -S local.rules
# A reference set is in /usr/share/nmaplab/reference.rules

alert icmp $EXTERNAL_NET any -> $HOME_NET any (msg:"LOCAL ICMP echo request"; itype:8; classtype:misc-activity; sid:1000100; rev:1;)
`;
