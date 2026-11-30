import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PROMPT_HOST, PROMPT_USER } from '../nmap/shell';
import { sound } from './fx';

export interface TermLine { text: string; kind: 'cmd' | 'out' | 'sys' | 'live' }

/** Colour one line of nmap output by what it says. */
function cls(line: string): string {
  if (/QUITTING|Failed to resolve|unrecognized option|command not found|illegal|scans only|can be illegal|No such file|not allow|limit reached|not installed/.test(line)) return 'err';
  if (/^\|/.test(line)) return 'nse';
  if (/^(Starting Nmap|Nmap done|Service detection|OS and Service|# Nmap)/.test(line)) return 'meta';
  if (/^Nmap scan report/.test(line)) return 'report';
  if (/FLAG\{/.test(line)) return 'flag';
  if (/^\d+\/(tcp|udp)\s+open\s/.test(line) || /Discovered open port/.test(line)) return 'open';
  if (/^\d+\/(tcp|udp)\s+closed\s/.test(line)) return 'closed';
  if (/^\d+\/(tcp|udp)\s+(filtered|open\|filtered|unfiltered)\s/.test(line)) return 'filtered';
  if (/^(PORT|HOP)\s/.test(line)) return 'head';
  if (/^(Not shown|All \d+ scanned|Note:|Warning:)/.test(line)) return 'note';
  return '';
}

const COMPLETE = ['nmap', 'sudo nmap', 'scanme.nmap.org', '10.10.10.0/24', 'web01.range.lab', 'files.range.lab', 'db01.range.lab', 'printer.range.lab', 'vault.range.lab', 'gw.range.lab', 'scope.txt', '--script', '--top-ports', '--reason', '--open', '--traceroute', '--version-intensity'];

export function Terminal({ lines, busy, progress, onSubmit, onClear, history, files, placeholder, live }: {
  lines: TermLine[];
  busy: boolean;
  progress?: { label: string; pct: number };
  onSubmit: (line: string) => void;
  onClear: () => void;
  history: string[];
  files: string[];
  placeholder: string;
  live: boolean;
}) {
  const [input, setInput] = useState('');
  const [hi, setHi] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const inp = useRef<HTMLInputElement>(null);

  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [lines, progress]);
  useEffect(() => { if (!busy) inp.current?.focus(); }, [busy]);

  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (busy) return;
      const v = input; setInput(''); setHi(-1); onSubmit(v); return;
    }
    if (e.key === 'ArrowUp' && history.length) {
      e.preventDefault();
      const n = hi < 0 ? history.length - 1 : Math.max(0, hi - 1);
      setHi(n); setInput(history[n]); return;
    }
    if (e.key === 'ArrowDown' && hi >= 0) {
      e.preventDefault();
      const n = hi + 1;
      if (n >= history.length) { setHi(-1); setInput(''); } else { setHi(n); setInput(history[n]); }
      return;
    }
    if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); onClear(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const m = /(\S*)$/.exec(input)!;
      const word = m[1];
      if (!word) return;
      const hit = [...COMPLETE, ...files].filter((c) => c.startsWith(word) && c !== word);
      if (hit.length === 1) setInput(input.slice(0, input.length - word.length) + hit[0] + ' ');
      return;
    }
    if (e.key.length === 1) sound.key();
  };

  const prompt = <span className="prompt"><b>{PROMPT_USER}@{PROMPT_HOST}</b>:~$</span>;

  return (
    <div className={`term${live ? ' is-live' : ''}`} onClick={() => inp.current?.focus()}>
      <div className="term-scroll" ref={box} role="log" aria-live="polite">
        {lines.map((l, i) => (
          l.kind === 'cmd'
            ? <div key={i} className="tl cmd">{prompt} {l.text}</div>
            : <pre key={i} className={`tl ${l.kind}`}>{l.text.split('\n').map((s, j) => <span key={j} className={cls(s)}>{s}{'\n'}</span>)}</pre>
        ))}
        {busy && progress && (
          <div className="tl progress">
            <span>{progress.label}</span>
            <span className="bar"><i style={{ width: `${Math.round(progress.pct * 100)}%` }} /></span>
            <span>{(progress.pct * 100).toFixed(1)}%</span>
          </div>
        )}
      </div>
      <div className="term-input">
        {prompt}
        <input
          ref={inp}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={key}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          placeholder={placeholder}
          aria-label="terminal"
          disabled={busy}
        />
      </div>
    </div>
  );
}
