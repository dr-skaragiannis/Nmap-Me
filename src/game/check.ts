// Answer checking and helpers for objective predicates. Pure, so tests and the UI agree.
import type { HostResult, PortState } from '../nmap/scan';
import type { Objective, RunCtx } from './types';

export function normalise(input: string, format: 'text' | 'number' | 'exact' = 'text'): string {
  let s = input.trim();
  // Flags are written NMAP{...} (the book's format); flag{...} and no wrapper are accepted too.
  const wrapped = /^(?:nmap|flag)\{(.*)\}$/i.exec(s);
  if (wrapped && format !== 'exact') s = wrapped[1].trim();
  switch (format) {
    case 'exact': return s;
    case 'number': return s.replace(/[\s_,.]/g, '').replace(/^\+/, '').replace(/^0+(?=\d)/, '');
    default:
      return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
        .replace(/^["'«“]+|["'»”]+$/g, '').replace(/[.!]+$/, '').replace(/\s+/g, ' ').trim();
  }
}

/** True when `input` answers a flag objective. `outputs`: the student's live-scan output, for `fromOutput` flags. Never throws. */
export function checkFlag(o: Objective, input: string, outputs: string[] = []): boolean {
  const f = o.flag;
  if (!f || !input.trim()) return false;
  if (f.answers?.some((a) => normalise(a, f.format) === normalise(input, f.format))) return true;
  if (f.fromOutput) {
    const re = new RegExp(f.fromOutput.source, f.fromOutput.flags.replace('g', '') + 'g');
    for (const text of outputs) for (const m of text.matchAll(re)) if (m[1] && normalise(m[1], f.format) === normalise(input, f.format)) return true;
  }
  if (f.validate) {
    try { return f.validate(input.trim()); } catch { return false; }
  }
  return false;
}

/** A host in the result, by IP or name, that was up. */
export function host(r: RunCtx, ipOrName: string): HostResult | undefined {
  if (!r.scan.ok) return undefined;
  return r.scan.hosts.find((h) => h.up && (h.ip === ipOrName || h.model?.name === ipOrName));
}

/** Port state as printed or summarised for one host (undefined when not scanned). */
export function stateOf(h: HostResult | undefined, port: number, proto: 'tcp' | 'udp' = 'tcp'): PortState | undefined {
  return h?.ports.find((p) => p.port === port && p.proto === proto)?.state ?? h?.open.find((p) => p.port === port && p.proto === proto)?.state;
}

export const opts = (r: RunCtx) => r.scan.opts;
export const SCANME = 'scanme.nmap.org';
