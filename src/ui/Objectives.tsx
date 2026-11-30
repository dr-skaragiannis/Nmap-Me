import { useState, type FormEvent } from 'react';
import type { Mission, Objective } from '../game/types';
import { key } from '../game/missions';
import { award, type Save } from '../game/progress';
import { useLang, useT } from '../app/i18n';
import { Rich, renderInline } from '../app/rich';

const KIND: Record<'recall' | 'predict' | 'lab', [string, string]> = {
  recall: ['Recall', 'Ανάκληση'], predict: ['Predict', 'Πρόβλεψη'], lab: ['Lab', 'Εργαστήριο'],
};
const KIND_HELP: Record<'recall' | 'predict' | 'lab', [string, string]> = {
  recall: ['A fact from the briefing or the book.', 'Στοιχείο από την ενημέρωση ή το βιβλίο.'],
  predict: ['Reason it out from how the probes work.', 'Συμπεράνετέ το από το πώς δουλεύουν τα πακέτα.'],
  lab: ['Read it from the lab terminal output.', 'Διαβάστε το από την έξοδο του τερματικού του εργαστηρίου.'],
};

/** The CTF board: every objective of the mission with its points. */
export function Objectives({ mission, save, onFlag, onHint, onReveal }: {
  mission: Mission;
  save: Save;
  onFlag: (o: Objective, input: string, el: HTMLElement) => boolean;
  onHint: (o: Objective) => void;
  onReveal: (o: Objective) => void;
}) {
  const t = useT();
  const doneN = mission.objectives.filter((o) => save.done.includes(key(mission, o.id))).length;
  // The first unfinished objective is the suggested next step.
  const next = mission.objectives.find((o) => !save.done.includes(key(mission, o.id)));
  return (
    <section className="board" aria-label={t('Objectives', 'Στόχοι')}>
      <header className="board-head">
        <span>{t('Objectives', 'Στόχοι')}</span>
        <span className="board-count">{doneN}/{mission.objectives.length}</span>
      </header>
      <div className="board-list">
        {mission.objectives.map((o) => (
          <Card key={o.id} o={o} mission={mission} save={save} active={o === next} onFlag={onFlag} onHint={onHint} onReveal={onReveal} />
        ))}
      </div>
    </section>
  );
}

function Card({ o, mission, save, active, onFlag, onHint, onReveal }: {
  o: Objective; mission: Mission; save: Save; active: boolean;
  onFlag: (o: Objective, input: string, el: HTMLElement) => boolean;
  onHint: (o: Objective) => void; onReveal: (o: Objective) => void;
}) {
  const { lang } = useLang();
  const t = useT();
  const pick = (b: [string, string]) => (lang === 'el' ? b[1] : b[0]);
  const k = key(mission, o.id);
  const done = save.done.includes(k);
  const hinted = save.hinted.includes(k), revealed = save.revealed.includes(k);
  const [input, setInput] = useState('');
  const [wrong, setWrong] = useState(0);
  const [open, setOpen] = useState(false);
  const worth = done ? save.xp[k] ?? o.xp : award(o.xp, hinted, revealed);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!input.trim()) return;
    if (onFlag(o, input, e.currentTarget)) { setInput(''); setWrong(0); } else setWrong((n) => n + 1);
  };

  return (
    <article className={`obj${done ? ' done' : ''}${active ? ' active' : ''}`} data-obj={o.id}>
      <header onClick={done ? () => setOpen(!open) : undefined}>
        <span className={`obj-kind ${o.flag ? 'flag' : 'run'}`}>{o.flag ? '⚑' : '›_'}</span>
        <b>{pick(o.title)}</b>
        {o.flag?.kind && <span className={`obj-chip ${o.flag.kind}`} title={pick(KIND_HELP[o.flag.kind])}>{pick(KIND[o.flag.kind])}</span>}
        <span className="obj-xp">{done ? '✓ ' : ''}{worth} XP</span>
      </header>
      {(!done || open) && <div className="obj-task">{renderInline(pick(o.task))}</div>}
      {!done && o.flag && (
        <form className="flag-form" onSubmit={submit}>
          <span className="flag-pre">NMAP{'{'}</span>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={o.flag.placeholder?.replace(/^(?:NMAP|flag)\{|\}$/gi, '') ?? '…'}
            spellCheck={false}
            autoComplete="off"
            aria-label={t('Flag', 'Σημαία')}
            className={wrong ? 'wrong' : ''}
          />
          <span className="flag-pre">{'}'}</span>
          <button className="btn small" disabled={!input.trim()}>{t('Submit', 'Υποβολή')}</button>
        </form>
      )}
      {!done && wrong > 0 && <div className="obj-wrong">{t(`Not the flag (${wrong}). Check the output again.`, `Δεν είναι η σημαία (${wrong}). Ξανακοιτάξτε την έξοδο.`)}</div>}
      {!done && (
        <div className="obj-help">
          {!hinted
            ? <button className="link" onClick={() => onHint(o)}>{t('Hint (−25% XP)', 'Υπόδειξη (−25% XP)')}</button>
            : <div className="obj-hint"><Rich text={pick(o.hint)} /></div>}
          {hinted && !revealed && <button className="link" onClick={() => onReveal(o)}>{t('Show the solution (−60% XP)', 'Δείξε τη λύση (−60% XP)')}</button>}
        </div>
      )}
      {((done && open) || (!done && revealed)) && (
        <div className="obj-solution">
          {o.cmd && <code className="obj-cmd">$ {o.cmd}</code>}
          <Rich text={pick(o.solution)} />
        </div>
      )}
    </article>
  );
}
