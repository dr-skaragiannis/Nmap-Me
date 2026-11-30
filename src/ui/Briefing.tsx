import { useEffect, useState } from 'react';
import type { Mission } from '../game/types';
import { useLang, useT } from '../app/i18n';
import { Rich } from '../app/rich';
import { Visual } from './visuals';
import { SkButton } from './Sakuga';

/** Full-screen mission briefing: one card at a time, visual left, text right. */
export function Briefing({ mission, onClose }: { mission: Mission; onClose: () => void }) {
  const { lang } = useLang();
  const t = useT();
  const pick = (b: [string, string]) => (lang === 'el' ? b[1] : b[0]);
  const [i, setI] = useState(0);
  const card = mission.briefing[i];
  const last = i === mission.briefing.length - 1;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, mission.briefing.length - 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
      else if (e.key === 'Escape') onClose();
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [mission, onClose]);

  return (
    <div className="briefing" role="dialog" aria-modal="true" aria-label={t('Mission briefing', 'Ενημέρωση αποστολής')}>
      <header className="br-head">
        <span className="br-op">{t('OP', 'ΕΠΙΧ.')} {String(mission.n).padStart(2, '0')}</span>
        <h2>{pick(mission.codename)}</h2>
        <span className="br-sub">{pick(mission.title)}</span>
        <button className="btn ghost" onClick={onClose}>{t('Skip briefing', 'Παράλειψη')} <kbd>Esc</kbd></button>
      </header>
      <div className="br-body" key={i}>
        <div className="br-visual">{card.visual ? <Visual v={card.visual} /> : <div className="br-novis">{String(i + 1).padStart(2, '0')}</div>}</div>
        <div className="br-text">
          <h3>{pick(card.title)}</h3>
          <Rich text={pick(card.body)} />
        </div>
      </div>
      <footer className="br-foot">
        <div className="br-dots">
          {mission.briefing.map((_, k) => <button key={k} className={k === i ? 'on' : k < i ? 'seen' : ''} onClick={() => setI(k)} aria-label={`${k + 1}`} />)}
        </div>
        <div className="br-nav">
          <button className="btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}>{t('Back', 'Πίσω')}</button>
          {last
            ? <SkButton onClick={onClose}>{t('Begin operation', 'Έναρξη επιχείρησης')}</SkButton>
            : <button className="btn" onClick={() => setI(i + 1)}>{t('Next', 'Επόμενο')}</button>}
        </div>
      </footer>
    </div>
  );
}
