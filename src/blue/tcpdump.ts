// `tcpdump -nn -r capture.pcap`: the captured packets in tcpdump's text format.
import type { Packet } from './traffic';

/** tcpdump's flag notation: S, S., R., ., P., F., FPU, none. */
export function tcpdumpFlags(f: string | undefined): string {
  if (!f) return 'none';
  const ack = f.includes('A');
  const rest = f.replace('A', '');
  if (!rest) return '.';
  return rest + (ack ? '.' : '');
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
function clock(start: Date, t: number): string {
  const d = new Date(start.getTime() + Math.floor(t * 1000));
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(Math.round((t * 1e6) % 1e6) % 1e6, 6)}`;
}

const ICMP_NAMES: Record<string, string> = { '8/0': 'echo request', '0/0': 'echo reply', '13/0': 'time stamp query', '14/0': 'time stamp reply', '8/9': 'echo request' };

export function tcpdumpLine(p: Packet, start: Date): string {
  const ts = clock(start, p.t);
  if (p.proto === 'ICMP') {
    const k = `${p.icmp!.type}/${p.icmp!.code}`;
    if (p.icmp!.type === 3) {
      const what = p.icmp!.code === 3 ? `${p.src} udp port ${/port (\d+)/.exec(p.payload ?? '')?.[1] ?? '?'} unreachable` : `host ${p.src} unreachable - admin prohibited filter`;
      return `${ts} IP ${p.src} > ${p.dst}: ICMP ${what}, length ${p.len - 20}`;
    }
    const id = /id=(\d+)/.exec(p.payload ?? '')?.[1] ?? '0';
    return `${ts} IP ${p.src} > ${p.dst}: ICMP ${ICMP_NAMES[k] ?? `type-#${p.icmp!.type}`}, id ${id}, seq 0, length ${p.len - 20}`;
  }
  const ends = `${p.src}.${p.sport} > ${p.dst}.${p.dport}`;
  if (p.proto === 'UDP') return `${ts} IP ${ends}: UDP, length ${(p.payload ?? '').length}`;
  const len = (p.payload ?? '').length;
  const win = p.dir === 'out' ? 1024 : 64240;
  const extra = p.flags === 'S' || p.flags === 'SA' ? ', options [mss 1460]' : '';
  const data = len ? `: ${p.payload!.split('\r\n')[0].slice(0, 60)}` : '';
  return `${ts} IP ${ends}: Flags [${tcpdumpFlags(p.flags)}], seq 0, win ${win}${extra}, length ${len}${data}`;
}

/** Simple filters: tcp, udp, icmp, port N, host IP, src/dst host IP (joined by "and"). */
export function tcpdump(packets: Packet[], start: Date, filter: string[], count?: number): string {
  const words = filter.join(' ').replace(/'/g, '').split(/\s+/).filter((w) => w && w !== 'and');
  const tests: ((p: Packet) => boolean)[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === 'tcp' || w === 'udp' || w === 'icmp') tests.push((p) => p.proto.toLowerCase() === w);
    else if (w === 'port') { const n = Number(words[++i]); tests.push((p) => p.sport === n || p.dport === n); }
    else if (w === 'host') { const h = words[++i]; tests.push((p) => p.src === h || p.dst === h); }
    else if ((w === 'src' || w === 'dst') && words[i + 1] === 'host') { const h = words[i + 2]; i += 2; tests.push((p) => (w === 'src' ? p.src : p.dst) === h); }
    else return `tcpdump: syntax error in filter expression: ${w}`;
  }
  const sel = packets.filter((p) => tests.every((f) => f(p)));
  const shown = count === undefined ? sel : sel.slice(0, count);
  return [`reading from file capture.pcap, link-type EN10MB (Ethernet), snapshot length 262144`, ...shown.map((p) => tcpdumpLine(p, start))].join('\n');
}
