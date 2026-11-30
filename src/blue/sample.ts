// Briefing samples for the blue missions, produced by running real shell lines on
// a fresh shell with a fixed clock: the pictures match what students will see.
import { exec, newShell } from '../nmap/shell';

export const SAMPLE_CLOCK = () => new Date(2026, 10, 30, 9, 41, 0);

/** Run the lines in order on a fresh shell; return the last one's output, filtered and trimmed. */
export function blueSample(lines: string[], { keep, max }: { keep?: (l: string) => boolean; max?: number } = {}): string {
  const sh = newShell(SAMPLE_CLOCK);
  let text = '';
  for (const l of lines) text = exec(sh, l).text;
  let out = text.split('\n');
  if (keep) out = out.filter(keep);
  if (max) out = out.slice(0, max);
  return out.join('\n');
}

/** [line index, note] for the first line matching `re` (notes pinned by content, not by number). */
export function noteAt(text: string, re: RegExp, note: [string, string]): [number, [string, string]] {
  const i = text.split('\n').findIndex((l) => re.test(l));
  return [Math.max(0, i), note];
}
