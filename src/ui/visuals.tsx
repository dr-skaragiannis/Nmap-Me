// Pictures for briefing cards. Each one explains a mechanism, not decoration.
import type { Technique } from '../nmap/parse';
import type { Bi, VisualSpec } from '../game/types';
import { useLang, useT } from '../app/i18n';

type Pkt = { dir: 'out' | 'in'; label: string; lost?: boolean };

const PROBE: Record<Technique, string> = { sS: 'SYN', sT: 'SYN', sA: 'ACK', sF: 'FIN', sN: '(no flags)', sX: 'FIN PSH URG', sU: 'UDP' };

function exchange(tech: Technique, state: 'open' | 'closed' | 'filtered'): { pkts: Pkt[]; verdict: string } {
  const p = PROBE[tech];
  if (state === 'filtered') {
    const verdict = tech === 'sU' || tech === 'sF' || tech === 'sN' || tech === 'sX' ? 'open|filtered' : 'filtered';
    return { pkts: [{ dir: 'out', label: p, lost: true }, { dir: 'out', label: `${p} (retry)`, lost: true }], verdict };
  }
  switch (tech) {
    case 'sS': return state === 'open'
      ? { pkts: [{ dir: 'out', label: 'SYN' }, { dir: 'in', label: 'SYN/ACK' }, { dir: 'out', label: 'RST' }], verdict: 'open' }
      : { pkts: [{ dir: 'out', label: 'SYN' }, { dir: 'in', label: 'RST/ACK' }], verdict: 'closed' };
    case 'sT': return state === 'open'
      ? { pkts: [{ dir: 'out', label: 'SYN' }, { dir: 'in', label: 'SYN/ACK' }, { dir: 'out', label: 'ACK' }, { dir: 'out', label: 'RST' }], verdict: 'open' }
      : { pkts: [{ dir: 'out', label: 'SYN' }, { dir: 'in', label: 'RST/ACK' }], verdict: 'closed' };
    case 'sA': return { pkts: [{ dir: 'out', label: 'ACK' }, { dir: 'in', label: 'RST' }], verdict: 'unfiltered' };
    case 'sU': return state === 'open'
      ? { pkts: [{ dir: 'out', label: 'UDP' }, { dir: 'in', label: 'UDP reply' }], verdict: 'open' }
      : { pkts: [{ dir: 'out', label: 'UDP' }, { dir: 'in', label: 'ICMP port unreachable' }], verdict: 'closed' };
    default: return state === 'open'
      ? { pkts: [{ dir: 'out', label: p }, { dir: 'out', label: `${p} (retry)` }], verdict: 'open|filtered' }
      : { pkts: [{ dir: 'out', label: p }, { dir: 'in', label: 'RST' }], verdict: 'closed' };
  }
}

const tone = (s: string) => (s === 'open' ? 'open' : s === 'closed' ? 'closed' : s === 'unfiltered' ? 'unf' : 'filt');

function Handshake({ tech, state }: { tech: Technique; state: 'open' | 'closed' | 'filtered' }) {
  const t = useT();
  const { pkts, verdict } = exchange(tech, state);
  const H = 70 + pkts.length * 56;
  return (
    <figure className="vis handshake">
      <svg viewBox={`0 0 520 ${H}`} role="img" aria-label={`${tech} ${state}: ${pkts.map((p) => p.label).join(', ')} → ${verdict}`}>
        <text x="60" y="24" className="hs-who op">{t('you', 'εσείς')}</text>
        <text x="460" y="24" className="hs-who tg">{t('target port', 'θύρα στόχου')}</text>
        <line x1="60" y1="36" x2="60" y2={H - 8} className="hs-life" />
        <line x1="460" y1="36" x2="460" y2={H - 8} className="hs-life" />
        {state === 'filtered' && <g className="hs-wall"><rect x="300" y="36" width="14" height={H - 44} /><text x="307" y={H - 2}>{t('firewall', 'τείχος')}</text></g>}
        {pkts.map((p, i) => {
          const y = 66 + i * 56;
          const x0 = p.dir === 'out' ? 62 : 458, x1 = p.lost ? 298 : p.dir === 'out' ? 458 : 62;
          return (
            <g key={i} className={`hs-pkt ${p.dir}${p.lost ? ' lost' : ''}`} style={{ animationDelay: `${i * 0.55}s` }}>
              <line x1={x0} y1={y} x2={x1} y2={y + 14} />
              <polygon points={p.dir === 'out' ? `${x1},${y + 14} ${x1 - 10},${y + 7} ${x1 - 7},${y + 17}` : `${x1},${y + 14} ${x1 + 10},${y + 7} ${x1 + 7},${y + 17}`} />
              <text x={(x0 + x1) / 2} y={y - 4}>{p.label}{p.lost ? ' ✕' : ''}</text>
            </g>
          );
        })}
      </svg>
      <figcaption><code>-{tech}</code> → <b className={`st ${tone(verdict)}`}>{verdict}</b></figcaption>
    </figure>
  );
}

const STATES: [string, Bi][] = [
  ['open', ['An application accepts connections here.', 'Μια εφαρμογή δέχεται συνδέσεις εδώ.']],
  ['closed', ['Reachable, answers, but nothing listens.', 'Προσβάσιμη, απαντά, αλλά τίποτα δεν ακούει.']],
  ['filtered', ['No answer (or ICMP prohibited): a firewall drops the probes.', 'Καμία απάντηση (ή ICMP απαγόρευσης): ένα τείχος απορρίπτει τα πακέτα.']],
  ['unfiltered', ['ACK scan only: reachable, open or closed unknown.', 'Μόνο σε ACK scan: προσβάσιμη, άγνωστο αν είναι ανοιχτή ή κλειστή.']],
  ['open|filtered', ['UDP, FIN, NULL, Xmas: silence could mean either.', 'UDP, FIN, NULL, Xmas: η σιωπή μπορεί να σημαίνει και τα δύο.']],
  ['closed|filtered', ['Only the rare IP ID idle scan reports this.', 'Μόνο η σπάνια σάρωση IP ID idle το αναφέρει.']],
];

function States() {
  const { lang } = useLang();
  return (
    <figure className="vis states">
      {STATES.map(([s, d]) => (
        <div key={s} className="st-row"><b className={`st ${tone(s)}`}>{s}</b><span>{lang === 'el' ? d[1] : d[0]}</span></div>
      ))}
    </figure>
  );
}

const PHASES: Bi[] = [
  ['Host discovery', 'Ανίχνευση υπολογιστών'], ['Port scan', 'Σάρωση θυρών'], ['Versions', 'Εκδόσεις'],
  ['OS detection', 'Λειτουργικό'], ['Scripts (NSE)', 'Σενάρια (NSE)'], ['Output', 'Έξοδος'],
];
const FLAGS = ['-sn  -Pn', '-sS -sT -sU  -p', '-sV', '-O', '-sC  --script', '-oN -oG -oX'];

function Pipeline({ focus }: { focus: number }) {
  const { lang } = useLang();
  return (
    <figure className="vis pipeline">
      {PHASES.map((p, i) => (
        <div key={i} className={`ph${i === focus ? ' on' : ''}${i < focus ? ' past' : ''}`}>
          <span className="ph-n">{i + 1}</span>
          <b>{lang === 'el' ? p[1] : p[0]}</b>
          <code>{FLAGS[i]}</code>
        </div>
      ))}
    </figure>
  );
}

function Anatomy({ cmd, parts }: { cmd: string; parts: [string, Bi][] }) {
  const { lang } = useLang();
  // Split the command into labelled and plain runs, in order.
  const runs: { text: string; label?: string; i?: number }[] = [];
  let rest = cmd;
  parts.forEach(([tok, lab], i) => {
    const at = rest.indexOf(tok);
    if (at < 0) return;
    if (at > 0) runs.push({ text: rest.slice(0, at) });
    runs.push({ text: tok, label: lang === 'el' ? lab[1] : lab[0], i });
    rest = rest.slice(at + tok.length);
  });
  if (rest) runs.push({ text: rest });
  return (
    <figure className="vis anatomy">
      <div className="an-cmd"><span className="an-prompt">$</span>{runs.map((r, k) => <span key={k} className={r.label ? `tok t${r.i! % 5}` : ''}>{r.text}</span>)}</div>
      <ol className="an-labels">
        {runs.filter((r) => r.label).map((r) => <li key={r.i} className={`t${r.i! % 5}`}><code>{r.text}</code><span>{r.label}</span></li>)}
      </ol>
    </figure>
  );
}

function Output({ text, notes }: { text: string; notes: [number, Bi][] }) {
  const { lang } = useLang();
  const byLine = new Map(notes.map(([l, n]) => [l, lang === 'el' ? n[1] : n[0]]));
  let k = 0;
  return (
    <figure className="vis outvis">
      {text.split('\n').map((l, i) => {
        const note = byLine.get(i);
        return (
          <div key={i} className={`ol${note ? ' noted' : ''}`}>
            <pre>{l || ' '}</pre>
            {note && <span className="ol-note"><i>{++k}</i>{note}</span>}
          </div>
        );
      })}
    </figure>
  );
}

const TIMING: [string, string, number, Bi][] = [
  ['-T0', 'paranoid', 300, ['5 min between probes: IDS evasion, in theory', '5 λεπτά ανά πακέτο: αποφυγή IDS, θεωρητικά']],
  ['-T1', 'sneaky', 15, ['15 s between probes', '15 δευτ. ανά πακέτο']],
  ['-T2', 'polite', 0.4, ['0.4 s between probes: spares slow links', '0,4 δευτ. ανά πακέτο: φείδεται αργών γραμμών']],
  ['-T3', 'normal', 0.003, ['the default, parallel and adaptive', 'η προεπιλογή, παράλληλη και προσαρμοστική']],
  ['-T4', 'aggressive', 0.0018, ['shorter timeouts: good on fast networks', 'μικρότεροι χρόνοι αναμονής: για γρήγορα δίκτυα']],
  ['-T5', 'insane', 0.0013, ['may miss ports to save time', 'μπορεί να χάσει θύρες για να κερδίσει χρόνο']],
];

function Timing() {
  const { lang } = useLang();
  const t = useT();
  const fmt = (s: number) => (s >= 86400 ? `${(s / 86400).toFixed(1)} ${t('days', 'μέρες')}` : s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s >= 60 ? `${(s / 60).toFixed(1)} min` : `${s.toFixed(1)} s`);
  return (
    <figure className="vis timing">
      <div className="tm-cap">{t('1,000 ports, one host, about how long:', '1.000 θύρες, ένας υπολογιστής, περίπου πόσο:')}</div>
      {TIMING.map(([f, n, per, d]) => {
        const secs = per * 1000;
        const w = Math.max(2, (Math.log10(secs + 1) / Math.log10(300001)) * 100);
        return (
          <div key={f} className="tm-row">
            <code>{f}</code><span className="tm-name">{n}</span>
            <span className="tm-bar"><i style={{ width: `${w}%` }} /></span>
            <span className="tm-time">{fmt(secs)}</span>
            <span className="tm-note">{lang === 'el' ? d[1] : d[0]}</span>
          </div>
        );
      })}
    </figure>
  );
}

export function Visual({ v }: { v: VisualSpec }) {
  switch (v.kind) {
    case 'handshake': return <Handshake tech={v.tech} state={v.state} />;
    case 'states': return <States />;
    case 'pipeline': return <Pipeline focus={v.focus} />;
    case 'anatomy': return <Anatomy cmd={v.cmd} parts={v.parts} />;
    case 'output': return <Output text={v.text} notes={v.notes} />;
    case 'timing': return <Timing />;
  }
}
