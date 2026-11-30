// The packets a scan puts on the wire, as the sensor in front of the training
// range (10.10.10.0/24) would capture them. Built from the simulator's own
// decisions (probe(), discovery, -sV, NSE, -O), so what the defender sees always
// matches what the attacker's terminal printed. Deterministic.
import { ATTACKER, portTruth, type Host, type Proto } from '../nmap/hosts';
import { probe, type HostResult, type ScanResult } from '../nmap/scan';
import type { Opts, Technique } from '../nmap/parse';
import { rank, topList } from '../nmap/services';
import { inRange } from './response';

export interface Packet {
  /** Seconds since the scan started. */
  t: number;
  src: string;
  sport: number;
  dst: string;
  dport: number;
  proto: 'TCP' | 'UDP' | 'ICMP';
  /** TCP flags as letters in FSRPAU order of appearance, e.g. 'S', 'SA', 'RA', 'R', 'A', 'F', 'FPU', '' (NULL), 'PA'. */
  flags?: string;
  icmp?: { type: number; code: number };
  payload?: string;
  /** out: from the attacker towards the range. in: the range answering. */
  dir: 'out' | 'in';
  /** IP datagram length in bytes. */
  len: number;
}

export const NSE_UA = 'Mozilla/5.0 (compatible; Nmap Scripting Engine; https://nmap.org/book/nse.html)';
const MAX_PACKETS = 5000;
const ME = ATTACKER.ip;

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** Ports one technique covered on one host, as explicit numbers (filler numbers stand in for "the rest of the top N"). */
function portsFor(o: Opts, proto: Proto, h: Host | undefined): number[] {
  const p = o.ports;
  if (p.kind === 'list') return [...new Set(p.ports.filter((x) => !x.proto || x.proto === proto).map((x) => x.port))];
  const n = p.kind === 'top' ? p.n : 1000;
  const top = topList(n, proto);
  if (top) return top;
  const out = new Set<number>(topList(proto === 'tcp' ? 75 : 20, proto) ?? []);
  for (const s of h?.services ?? []) if (s.proto === proto && rank(s.port, proto) <= n) out.add(s.port);
  const avoid = new Set((h?.services ?? []).filter((s) => s.proto === proto).map((s) => s.port));
  // Deterministic filler: a fixed walk over 1..65535 skipping ranked ports and the host's other services.
  for (let i = 1; out.size < n && i < 70000; i++) {
    const q = ((i * 7919) % 65535) + 1;
    if (rank(q, proto) === Infinity && !avoid.has(q)) out.add(q);
  }
  return [...out].slice(0, n);
}

/** A host that answers nothing (an unused address, or -Pn on nothing). */
const VOID: Host = { ip: '', rtt: 0.002, hops: 2, ttl: 64, icmp: false, rfc793: true, tcpDefault: { state: 'closed', fw: 'drop' }, udpDefault: { state: 'closed', fw: 'drop' }, services: [] };

const TECH_FLAGS: Record<Exclude<Technique, 'sU'>, string> = { sS: 'S', sT: 'S', sA: 'A', sF: 'F', sN: '', sX: 'FPU' };

interface Probe { kind: 'disc' | 'port' | 'os' | 'svc'; build: (t: number) => Packet[] }

export function trafficOf(scan: ScanResult): Packet[] {
  const o = scan.opts;
  if (!scan.ok || !o || o.discovery === 'sL') return [];
  const hosts = scan.hosts.filter((h) => inRange(h.ip));
  if (!hosts.length) return [];
  // -g 53: raw probes leave from the chosen source port (a connect scan lets the kernel pick).
  const base = o.sourcePort !== undefined && o.privileged ? o.sourcePort : 33000 + (hash(o.argv.join(' ')) % 20000);
  let eph = 40000 + (hash(o.argv.join('|')) % 9000);
  const techs: Technique[] = o.techniques.length ? [...new Set(o.techniques)] : [o.privileged ? 'sS' : 'sT'];
  const disc: Probe[] = [], ports: Probe[] = [], late: Probe[] = [];

  const tcp = (src: string, sport: number, dst: string, dport: number, flags: string, dir: 'out' | 'in', payload?: string): Omit<Packet, 't'> =>
    ({ src, sport, dst, dport, proto: 'TCP', flags, dir, payload, len: (flags === 'S' || flags === 'SA' ? 44 : 40) + (payload?.length ?? 0) });
  const at = (t: number, p: Omit<Packet, 't'>): Packet => ({ t, ...p });

  for (const hr of hosts) {
    const h = hr.model ?? VOID;
    const ip = hr.ip, rtt = Math.max(h.rtt, 0.0005);
    // Host discovery (skipped with -Pn).
    if (o.discovery !== 'Pn') {
      const custom = o.probes.PS || o.probes.PA || o.probes.PU || o.probes.PE;
      const echo = (type: number, reply: number, len: number) => disc.push({ kind: 'disc', build: (t) => {
        const id = hash(ip + type) % 65536;
        const out = [at(t, { src: ME, sport: 0, dst: ip, dport: 0, proto: 'ICMP', icmp: { type, code: 0 }, dir: 'out', len, payload: `id=${id}` })];
        if (h.icmp) out.push(at(t + rtt, { src: ip, sport: 0, dst: ME, dport: 0, proto: 'ICMP', icmp: { type: reply, code: 0 }, dir: 'in', len, payload: `id=${id}` }));
        return out;
      } });
      const tcpDisc = (port: number, ack: boolean) => disc.push({ kind: 'disc', build: (t) => {
        const { state, fw } = portTruth(h, port, 'tcp');
        const sp = o.privileged ? base : eph++;
        const out = [at(t, tcp(ME, sp, ip, port, ack ? 'A' : 'S', 'out'))];
        if (fw !== 'allow') return out;
        if (ack) { if (!h.stateful) out.push(at(t + rtt, tcp(ip, port, ME, sp, 'R', 'in'))); return out; }
        if (state === 'open') { out.push(at(t + rtt, tcp(ip, port, ME, sp, 'SA', 'in')), at(t + rtt * 2, tcp(ME, sp, ip, port, o.privileged ? 'R' : 'A', 'out'))); }
        else out.push(at(t + rtt, tcp(ip, port, ME, sp, 'RA', 'in')));
        return out;
      } });
      const udpDisc = (port: number) => disc.push({ kind: 'disc', build: (t) => {
        const { state, fw } = portTruth(h, port, 'udp');
        const out = [at(t, { src: ME, sport: base, dst: ip, dport: port, proto: 'UDP', dir: 'out', len: 28 })];
        if (fw === 'allow' && state === 'closed') out.push(at(t + rtt, { src: ip, sport: 0, dst: ME, dport: 0, proto: 'ICMP', icmp: { type: 3, code: 3 }, dir: 'in', len: 56, payload: `udp port ${port} unreachable` }));
        return out;
      } });
      if (custom) {
        if (o.probes.PE) echo(8, 0, 28);
        for (const p of o.probes.PS ?? []) tcpDisc(p, false);
        for (const p of o.probes.PA ?? []) tcpDisc(p, true);
        for (const p of o.probes.PU ?? []) udpDisc(p);
      } else if (o.privileged) {
        echo(8, 0, 28); tcpDisc(443, false); tcpDisc(80, true); echo(13, 14, 40);
      } else {
        tcpDisc(80, false); tcpDisc(443, false);
      }
    }
    if (!hr.up || o.discovery === 'sn') continue;

    // Port scan, one probe per port per technique; filtered probes are retransmitted once.
    for (const tech of techs) {
      const proto: Proto = tech === 'sU' ? 'udp' : 'tcp';
      const list = portsFor(o, proto, h);
      const def = probe(h, -1, proto, tech).state;
      const special = list.filter((p) => probe(h, p, proto, tech).state !== def);
      const plain = list.filter((p) => probe(h, p, proto, tech).state === def);
      // Keep every interesting port; sample the rest so a -p- stays under the packet budget.
      const budget = Math.max(200, Math.floor((MAX_PACKETS * 0.8) / hosts.length / techs.length / 2));
      const stride = Math.max(1, Math.ceil(plain.length / budget));
      const chosen = [...special, ...plain.filter((_, i) => i % stride === 0)].sort((a, b) => hash(`${a}`) - hash(`${b}`));
      for (const port of chosen) {
        const r = probe(h, port, proto, tech);
        ports.push({ kind: 'port', build: (t) => {
          if (tech === 'sU') {
            const pk = [at(t, { src: ME, sport: base, dst: ip, dport: port, proto: 'UDP', dir: 'out', len: 28 })];
            if (r.reason === 'port-unreach') pk.push(at(t + rtt, { src: ip, sport: 0, dst: ME, dport: 0, proto: 'ICMP', icmp: { type: 3, code: 3 }, dir: 'in', len: 56, payload: `udp port ${port} unreachable` }));
            else if (r.reason === 'udp-response') pk.push(at(t + rtt, { src: ip, sport: port, dst: ME, dport: base, proto: 'UDP', dir: 'in', len: 76, payload: portTruth(h, port, 'udp').svc?.name ?? '' }));
            else if (r.reason === 'admin-prohibited') pk.push(at(t + rtt, { src: ip, sport: 0, dst: ME, dport: 0, proto: 'ICMP', icmp: { type: 3, code: 13 }, dir: 'in', len: 56 }));
            else pk.push(at(t + 1, { src: ME, sport: base, dst: ip, dport: port, proto: 'UDP', dir: 'out', len: 28 }));
            return pk;
          }
          const f = TECH_FLAGS[tech];
          const sp = tech === 'sT' ? eph++ : base;
          const pk = [at(t, tcp(ME, sp, ip, port, f, 'out'))];
          const back = (dt: number, fl: string) => pk.push(at(t + rtt * dt, tcp(ip, port, ME, sp, fl, 'in')));
          if (r.reason === 'no-response') pk.push(at(t + Math.max(rtt * 2, 0.3), tcp(ME, sp, ip, port, f, 'out')));
          else if (r.reason === 'admin-prohibited') pk.push(at(t + rtt, { src: ip, sport: 0, dst: ME, dport: 0, proto: 'ICMP', icmp: { type: 3, code: 13 }, dir: 'in', len: 56 }));
          else if (tech === 'sS') { if (r.state === 'open') { back(1, 'SA'); pk.push(at(t + rtt * 1.1, tcp(ME, sp, ip, port, 'R', 'out'))); } else back(1, 'RA'); }
          else if (tech === 'sT') { if (r.state === 'open') { back(1, 'SA'); pk.push(at(t + rtt * 1.1, tcp(ME, sp, ip, port, 'A', 'out')), at(t + rtt * 1.2, tcp(ME, sp, ip, port, 'RA', 'out'))); } else back(1, 'RA'); }
          else if (tech === 'sA') back(1, 'R');
          else back(1, 'RA');
          return pk;
        } });
      }
    }

    // -sV and NSE: full connections to the open TCP ports, with real payloads.
    const scripted = (p: HostResult['open'][number]) => p.scripts.map(([n]) => n);
    for (const p of hr.open.filter((x) => x.proto === 'tcp')) {
      const svc = portTruth(h, p.port, 'tcp').svc;
      const http = /http/.test(p.service) || [80, 443, 8080].includes(p.port);
      const convo: [dir: 'out' | 'in', payload: string][] = [];
      if (o.sV) {
        if (svc?.banner) convo.push(['in', svc.banner + '\r\n']);
        else if (http) convo.push(['out', 'GET / HTTP/1.0\r\n\r\n'], ['in', `HTTP/1.1 200 OK\r\nServer: ${svc?.scripts?.['http-server-header'] ?? svc?.product ?? 'httpd'}\r\n\r\n`]);
      }
      const names = scripted(p);
      if (http && (names.some((n) => n.startsWith('http')) || o.sC || o.scripts.some((s) => /http|default|safe|discovery|all|vuln/.test(s))))
        convo.push(['out', `GET / HTTP/1.1\r\nHost: ${ip}\r\nUser-Agent: ${NSE_UA}\r\nConnection: close\r\n\r\n`], ['in', `HTTP/1.1 200 OK\r\n\r\n<title>${svc?.scripts?.['http-title'] ?? ''}</title>`]);
      if (names.includes('ssh-hostkey')) convo.push(['out', 'SSH-2.0-Nmap-SSH2-Hostkey\r\n'], ['in', (svc?.banner ?? 'SSH-2.0-OpenSSH') + '\r\n']);
      if (names.includes('banner') && svc?.banner && !o.sV) convo.push(['in', svc.banner + '\r\n']);
      if (!convo.length) continue;
      late.push({ kind: 'svc', build: (t) => {
        const sp = eph++;
        const pk = [at(t, tcp(ME, sp, ip, p.port, 'S', 'out')), at(t + rtt, tcp(ip, p.port, ME, sp, 'SA', 'in')), at(t + rtt * 1.1, tcp(ME, sp, ip, p.port, 'A', 'out'))];
        convo.forEach(([d, pay], i) => pk.push(at(t + rtt * (2 + i), d === 'out' ? tcp(ME, sp, ip, p.port, 'PA', 'out', pay) : tcp(ip, p.port, ME, sp, 'PA', 'in', pay))));
        pk.push(at(t + rtt * (3 + convo.length), tcp(ME, sp, ip, p.port, 'FA', 'out')), at(t + rtt * (4 + convo.length), tcp(ip, p.port, ME, sp, 'FA', 'in')));
        return pk;
      } });
    }

    // -O: the TCP/IP fingerprinting probes, odd flag combinations included.
    if (o.O && hr.open.length) {
      const op = hr.open.find((x) => x.proto === 'tcp')?.port ?? 80;
      const cp = hr.ports.find((x) => x.state === 'closed' && x.proto === 'tcp')?.port ?? 1;
      const seq: [string, number][] = [['S', op], ['S', op], ['S', op], ['S', op], ['S', op], ['S', op], ['', op], ['SFPU', op], ['A', op], ['S', cp], ['A', cp], ['FPU', cp]];
      late.push({ kind: 'os', build: (t) => {
        const pk: Packet[] = [];
        seq.forEach(([f, port], i) => {
          const tt = t + i * 0.1, sp = base + 1 + i;
          pk.push(at(tt, tcp(ME, sp, ip, port, f, 'out')));
          const open = port === op;
          const reply = f === 'S' ? (open ? 'SA' : 'RA') : f === 'A' ? 'R' : f === 'SFPU' ? 'SA' : open ? '' : 'RA';
          if (reply) pk.push(at(tt + rtt, tcp(ip, port, ME, sp, reply, 'in')));
        });
        pk.push(at(t + 1.3, { src: ME, sport: 0, dst: ip, dport: 0, proto: 'ICMP', icmp: { type: 8, code: 9 }, dir: 'out', len: 148 }));
        pk.push(at(t + 1.4, { src: ME, sport: base, dst: ip, dport: cp, proto: 'UDP', dir: 'out', len: 328 }));
        return pk;
      } });
    }
  }

  // Lay the probes out over the scan's duration: discovery, then ports, then services.
  const T = Math.max(scan.seconds, 0.2);
  const place = (list: Probe[], from: number, to: number) => list.flatMap((p, i) => p.build(T * (from + ((to - from) * i) / Math.max(1, list.length))));
  const onlyDisc = o.discovery === 'sn';
  const packets: Packet[] = [
    ...place(disc, 0, onlyDisc ? 0.95 : 0.08),
    ...place(ports, 0.1, late.length ? 0.8 : 0.97),
    ...place(late, 0.82, 0.97),
  ];
  const all = o.decoys.length && o.privileged ? withDecoys(packets, o.decoys, o.argv.join(' ')) : packets;
  all.sort((a, b) => a.t - b.t);
  return all.slice(0, MAX_PACKETS).map((p) => ({ ...p, t: Math.round(p.t * 1e6) / 1e6 }));
}

/**
 * -D: every raw probe is sent once from each decoy and once from the real address, in the order given
 * ('ME' marks the real one; without ME it goes last). RND:n stands for n random public addresses.
 * Only probes sent from our address are copied: replies go to whoever the packet claims to be from,
 * so the sensor sees answers only for the real source. Full connections (-sV, scripts) are never decoyed.
 */
export function decoyList(decoys: string[], seed: string): string[] {
  const out: string[] = [];
  let n = 0;
  for (const d of decoys) {
    const rnd = /^RND(?::(\d+))?$/.exec(d);
    if (!rnd) { out.push(d === 'ME' ? ME : d); continue; }
    for (let i = 0; i < Number(rnd[1] ?? 1); i++) {
      const h = hash(`${seed}:${n++}`);
      // Public-looking unicast: first octet 11..223, never 10/127/172/192.
      let a = 11 + (h % 213); if ([127, 172, 192].includes(a)) a += 1;
      out.push(`${a}.${(h >>> 8) & 255}.${(h >>> 16) & 255}.${1 + ((h >>> 24) % 254)}`);
    }
  }
  if (!out.includes(ME)) out.push(ME);
  return out;
}

function withDecoys(packets: Packet[], decoys: string[], seed: string): Packet[] {
  const srcs = decoyList(decoys, seed);
  const out: Packet[] = [];
  for (const p of packets) {
    const raw = p.dir === 'out' && p.src === ME && !(p.proto === 'TCP' && p.payload);
    if (!raw) { out.push(p); continue; }
    // A few microseconds apart, like nmap's --packet-trace shows.
    srcs.forEach((src, i) => out.push({ ...p, src, t: p.t + i * 0.00001 }));
  }
  return out.slice(0, MAX_PACKETS);
}
