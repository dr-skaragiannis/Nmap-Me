// Briefing samples rendered by the simulator, so the pictures always match what the terminal prints.
import { runLine } from '../nmap/scan';

const AT = new Date(2026, 10, 30, 9, 41);

/** scanme's addresses are flag answers: briefings show them masked. */
export const maskAddresses = (t: string) =>
  t.replace(/45\.33\.32\.156/g, 'x.x.x.x').replace(/2600:3c01::f03c:91ff:fe18:bb2f/g, 'xxxx:…:xxxx');

/** Output of `cmd`, optionally only the lines that pass `keep`, or a saved file instead of the screen. Addresses are masked unless `mask: false`. */
export function sample(cmd: string, { keep, file, mask = true }: { keep?: (line: string, i: number) => boolean; file?: string; mask?: boolean } = {}): string {
  const r = runLine(cmd, AT);
  let text = file ? r.files[file].trimEnd() : r.text;
  if (keep) text = text.split('\n').filter(keep).join('\n');
  return mask ? maskAddresses(text) : text;
}

/** Drops the "Starting", "Other addresses" and footer lines, leaving the host report. */
export const reportOnly = (l: string) => !/^(Starting Nmap|Other addresses|Nmap done|Service detection|OS detection|OS and Service)/.test(l);
