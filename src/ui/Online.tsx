// Sign-in overlay and the shared leaderboard / CTF scoreboard.
import { useEffect, useState, type FormEvent } from 'react';
import { enter, localMode, fetchLeaderboard, fetchPlayers, fetchScoreboard, type LeaderRow, type Scoreboard, type Session } from '../game/cloud';
import { playerStats, sanitizeSave, type PlayerRecord } from '../game/analytics';
import { blankProfile, loadProfile, localName, sanitizeProfile, type Profile } from '../game/profile';
import { Avatar } from './Avatar';
import { MISSIONS } from '../game/missions';
import { rankOf, type Save } from '../game/progress';
import { useLang, useT } from '../app/i18n';

export function SignIn({ onDone, onOffline }: { onDone: (s: Session, save: Save | null) => void; onOffline: () => void }) {
  const t = useT();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [callsign, setCallsign] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { const r = await enter(mode, callsign.trim(), pin); onDone(r.session, r.save); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="signin" role="dialog" aria-modal="true" aria-label={t('Operator sign-in', 'Σύνδεση χειριστή')}>
      <form className="si-card" onSubmit={submit}>
        <span className="mp-eyebrow">{t('Operator access', 'Πρόσβαση χειριστή')}</span>
        <h2>{mode === 'login' ? t('Sign in', 'Σύνδεση') : t('New operator', 'Νέος χειριστής')}</h2>
        <p className="si-note">{localMode() ? t(
          'Your progress is saved in this browser and you appear on the leaderboard of this computer, with everyone else who signs in here. Pick a callsign, not your real name.',
          'Η πρόοδός σας αποθηκεύεται σε αυτόν τον φυλλομετρητή και εμφανίζεστε στην κατάταξη αυτού του υπολογιστή, μαζί με όσους συνδέονται εδώ. Διαλέξτε ψευδώνυμο, όχι το πραγματικό σας όνομα.',
        ) : t(
          'Your progress is saved on the server and you appear on the class leaderboard. Pick a callsign, not your real name.',
          'Η πρόοδός σας αποθηκεύεται στον διακομιστή και εμφανίζεστε στον πίνακα κατάταξης της τάξης. Διαλέξτε ψευδώνυμο, όχι το πραγματικό σας όνομα.',
        )}</p>
        <label>{t('Callsign', 'Ψευδώνυμο')}<input value={callsign} onChange={(e) => setCallsign(e.target.value)} autoComplete="username" required minLength={3} maxLength={20} pattern="[\p{L}\p{N}_.\-]{3,20}" /></label>
        <label>PIN<input type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={4} maxLength={32} /></label>
        {err && <div className="obj-wrong">{err}</div>}
        <button className="btn hot big" disabled={busy}>{mode === 'login' ? t('Sign in', 'Σύνδεση') : t('Create operator', 'Δημιουργία χειριστή')}</button>
        <div className="si-alt">
          <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>
            {mode === 'login' ? t('New here? Create an operator', 'Νέος/νέα; Δημιουργήστε χειριστή') : t('I already have a callsign', 'Έχω ήδη ψευδώνυμο')}
          </button>
          <button type="button" className="link" onClick={onOffline}>{t('Play offline on this device', 'Παίξτε εκτός σύνδεσης σε αυτή τη συσκευή')}</button>
        </div>
      </form>
    </div>
  );
}

const ago = (iso: string, lang: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang === 'el' ? 'el' : 'en', { numeric: 'auto' });
  if (s < 60) return rtf.format(-Math.round(s), 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86400), 'day');
};

/** Offline: you and the progress files imported in the educator view, on this device. */
function DeviceBoard({ save, onProfile }: { save: Save; onProfile: (c: string) => void }) {
  const t = useT();
  const { lang } = useLang();
  const pick = (b: [string, string]) => (lang === 'el' ? b[1] : b[0]);
  const me = localName() || t('you', 'εσείς');
  let roster: PlayerRecord[] = [];
  try { roster = (JSON.parse(localStorage.getItem('nmaplab:roster') || '[]') as PlayerRecord[]).map((r) => ({ ...r, save: sanitizeSave(r.save) })); } catch { /* none */ }
  const rows = [{ callsign: me, save, profile: loadProfile(), you: true }, ...roster.filter((r) => r.callsign !== me).map((r) => ({ ...r, you: false }))]
    .map((r) => ({ ...r, st: playerStats(r) })).sort((a, b) => b.st.xp - a.st.xp);
  return (
    <div className="ranks">
      <h1>{t('Leaderboard', 'Κατάταξη')}</h1>
      <p className="codex-sub">{t('On this device: your run and any progress files imported in the educator view. Connect a class server (Settings) for a live class leaderboard.', 'Σε αυτή τη συσκευή: η δική σας πρόοδος και όσα αρχεία προόδου εισήχθησαν στην προβολή εκπαιδευτικού. Συνδέστε διακομιστή τάξης (Ρυθμίσεις) για ζωντανή κατάταξη.')}</p>
      <table className="lb">
        <thead><tr><th>#</th><th>{t('Callsign', 'Ψευδώνυμο')}</th><th>XP</th><th>{t('Rank', 'Βαθμός')}</th><th>{t('Flags', 'Σημαίες')}</th><th>{t('Badges', 'Σήματα')}</th></tr></thead>
        <tbody>
          {rows.map((r, i) => {
            const p = (r.profile as Profile | undefined) ?? blankProfile();
            return (
              <tr key={r.callsign} className={r.you ? 'me' : ''} onClick={() => r.you && onProfile(r.callsign)}>
                <td>{i + 1}</td><td className="lb-op"><Avatar theme={p.avatar.theme} variant={p.avatar.variant} seed={r.callsign} size={28} /> {r.callsign}</td>
                <td>{r.st.xp}</td><td>{pick(rankOf(r.st.xp).rank.name)}</td><td>{r.st.solved}</td><td>{r.st.badges}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Leaderboard({ me, online, save, onProfile }: { me?: string; online: boolean; save: Save; onProfile: (callsign: string) => void }) {
  const t = useT();
  const { lang } = useLang();
  const pick = (b: [string, string]) => (lang === 'el' ? b[1] : b[0]);
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [board, setBoard] = useState<Scoreboard | null>(null);
  const [err, setErr] = useState('');
  const [avatars, setAvatars] = useState<Record<string, Profile['avatar']>>({});
  useEffect(() => {
    if (!online) return;
    const load = () => Promise.all([fetchLeaderboard(), fetchScoreboard(), fetchPlayers().catch(() => [])]).then(([r, b, ps]) => {
      setRows(r); setBoard(b); setErr('');
      setAvatars(Object.fromEntries(ps.map((p) => [p.callsign, sanitizeProfile(p.profile ?? {}).avatar])));
    }, (e: Error) => setErr(e.message));
    load();
    const id = setInterval(load, 15000); // the room watches it update
    return () => clearInterval(id);
  }, [online]);
  const title = (key: string) => {
    const [mid, oid] = key.split(':');
    const m = MISSIONS.find((x) => x.id === mid);
    const o = m?.objectives.find((x) => x.id === oid);
    return m && o ? `${String(m.n).padStart(2, '0')} · ${pick(o.title)}` : key;
  };
  if (!online) return <DeviceBoard save={save} onProfile={onProfile} />;
  const av = (c: string) => avatars[c] ?? blankProfile().avatar;
  const top = rows?.slice(0, 3) ?? [];
  return (
    <div className="ranks">
      <h1>{t('Leaderboard', 'Κατάταξη')}</h1>
      <p className="codex-sub">{t('Updates every 15 seconds.', 'Ανανεώνεται κάθε 15 δευτερόλεπτα.')}{err && ` · ${err}`}</p>
      <div className="podium">
        {[1, 0, 2].map((i) => top[i] && (
          <div key={i} className={`pod p${i + 1}${top[i].callsign === me ? ' me' : ''}`}>
            <span className="pod-place">{i + 1}</span>
            <Avatar theme={av(top[i].callsign).theme} variant={av(top[i].callsign).variant} seed={top[i].callsign} size={i === 0 ? 76 : 60} />
            <b>{top[i].callsign}</b>
            <span className="pod-xp">{top[i].xp} XP</span>
            <span className="pod-rank">{pick(rankOf(top[i].xp).rank.name)}</span>
            <i className="pod-block" />
          </div>
        ))}
      </div>
      <div className="ranks-grid">
        <section className="codex-sec">
          <h2>{t('Operators', 'Χειριστές')}</h2>
          <table className="lb">
            <thead><tr><th>#</th><th>{t('Callsign', 'Ψευδώνυμο')}</th><th>XP</th><th>{t('Flags', 'Σημαίες')}</th><th>{t('Badges', 'Σήματα')}</th><th>{t('Active', 'Ενεργός')}</th></tr></thead>
            <tbody>
              {(rows ?? []).map((r, i) => (
                <tr key={r.callsign} className={r.callsign === me ? 'me' : ''} onClick={() => onProfile(r.callsign)}>
                  <td>{i + 1}</td><td className="lb-op"><Avatar theme={av(r.callsign).theme} variant={av(r.callsign).variant} seed={r.callsign} size={28} /> {r.callsign}</td><td>{r.xp}</td><td>{r.solved}</td><td>{r.badges}</td><td>{ago(r.updated_at, lang)}</td>
                </tr>
              ))}
              {rows && !rows.length && <tr><td colSpan={6}>{t('No operators yet. Be the first.', 'Κανένας χειριστής ακόμη. Γίνετε ο πρώτος.')}</td></tr>}
            </tbody>
          </table>
        </section>
        <section className="codex-sec">
          <h2>{t('First blood', 'Πρώτο αίμα')}</h2>
          <ul className="feed">
            {board?.firstBloods.slice(0, 30).map((f) => <li key={f.key}><span className="fb">◆</span><b>{f.callsign}</b><span>{title(f.key)}</span><time>{ago(f.at, lang)}</time></li>)}
          </ul>
          <h2>{t('Live feed', 'Ζωντανή ροή')}</h2>
          <ul className="feed">
            {board?.recent.map((f, i) => <li key={i}><b>{f.callsign}</b><span>{title(f.key)}</span><em>+{f.xp}</em><time>{ago(f.at, lang)}</time></li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}
