// Operator profiles: edit your own (avatar, bio, hobbies, skills), browse the class.
import { useEffect, useRef, useState } from 'react';
import { AVATAR_THEMES, LIMITS, THEME_NAMES, blankProfile, loadProfile, localName, sanitizeProfile, splitTags, storeLocalName, storeProfile, type Profile } from '../game/profile';
import { fetchPlayer, fetchPlayers, putProfile, type PlayerCard, type Session } from '../game/cloud';
import { playerStats, missionAxes } from '../game/analytics';
import { rankOf, totalXp, type Save } from '../game/progress';
import { BADGES } from '../game/badges';
import { useLang, useT } from '../app/i18n';
import { Avatar } from './Avatar';
import { SpiderChart } from './charts';
import * as fx from './fx';

const pickL = (lang: string) => (b: [string, string]) => (lang === 'el' ? b[1] : b[0]);
const short = (s: string) => s.split(' ')[0];

/** Your own profile, editable. Online it is saved to the class server too. */
export function MyProfile({ save, session, online, onOperators }: { save: Save; session: Session | null; online: boolean; onOperators: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const pick = pickL(lang);
  const [p, setP] = useState<Profile>(loadProfile);
  const [name, setName] = useState(session?.callsign ?? localName());
  const [hob, setHob] = useState(p.hobbies.join(', '));
  const [sk, setSk] = useState(p.skills.join(', '));
  const [msg, setMsg] = useState('');
  const saveBtn = useRef<HTMLButtonElement>(null);
  // Online, the server copy wins when it exists (another device may have edited it).
  useEffect(() => {
    if (!online || !session) return;
    fetchPlayer(session.callsign).then((c) => {
      if (!c.profile) return;
      const sp = sanitizeProfile(c.profile);
      setP(sp); setHob(sp.hobbies.join(', ')); setSk(sp.skills.join(', ')); storeProfile(sp);
    }, () => {});
  }, [online, session]);

  const submit = async () => {
    const next = sanitizeProfile({ ...p, hobbies: splitTags(hob), skills: splitTags(sk) });
    setP(next); storeProfile(next);
    if (!session) storeLocalName(name);
    setMsg('');
    try {
      if (session && online) await putProfile(session, next);
      setMsg(t('Profile saved.', 'Το προφίλ αποθηκεύτηκε.'));
      if (saveBtn.current) fx.stamp(saveBtn.current, 'SAVED!', 'ΕΤΟΙΜΟ!');
    } catch (e) { setMsg((e as Error).message); }
  };

  const callsign = session?.callsign ?? (name || t('operator', 'χειριστής'));
  const st = playerStats({ callsign, save });
  const { rank } = rankOf(totalXp(save));
  return (
    <div className="profile">
      <section className="pf-card pf-hero">
        <Avatar theme={p.avatar.theme} variant={p.avatar.variant} seed={callsign} size={132} />
        <div className="pf-id">
          <span className="mp-eyebrow">{pick(rank.name)}</span>
          <h1>{callsign}</h1>
          <p className="pf-bio">{p.bio || t('No bio yet. Tell the class who you are.', 'Δεν υπάρχει βιογραφικό ακόμη. Πείτε στην τάξη ποιος/ποια είστε.')}</p>
          <div className="pf-tags">{p.skills.map((s) => <span key={s} className="ptag skill">{s}</span>)}{p.hobbies.map((h) => <span key={h} className="ptag hobby">{h}</span>)}</div>
          <dl className="pf-kpi">
            <div><dt>XP</dt><dd>{st.xp}</dd></div>
            <div><dt>{t('Flags', 'Σημαίες')}</dt><dd>{st.solved}</dd></div>
            <div><dt>{t('Accuracy', 'Ακρίβεια')}</dt><dd>{st.accuracy === null ? '–' : `${Math.round(st.accuracy * 100)}%`}</dd></div>
            <div><dt>{t('Badges', 'Σήματα')}</dt><dd>{st.badges}/{BADGES.length}</dd></div>
          </dl>
        </div>
        <div className="pf-spider">
          <SpiderChart size={300} axes={missionAxes.map((a) => short(pick(a.label)))} series={[{ name: callsign, values: st.missions, slot: 1 }]} />
        </div>
      </section>

      <section className="pf-card">
        <h2>{t('Avatar', 'Άβαταρ')}</h2>
        <div className="pf-themes" role="radiogroup" aria-label={t('Avatar theme', 'Θέμα άβαταρ')}>
          {AVATAR_THEMES.map((th) => (
            <button key={th} role="radio" aria-checked={p.avatar.theme === th} className={`pf-theme${p.avatar.theme === th ? ' on' : ''}`} onClick={() => setP({ ...p, avatar: { theme: th, variant: p.avatar.variant } })}>
              <Avatar theme={th} variant={p.avatar.variant} seed={callsign} size={56} />
              <span>{pick(THEME_NAMES[th])}</span>
            </button>
          ))}
        </div>
        <div className="pf-variants" role="radiogroup" aria-label={t('Variant', 'Παραλλαγή')}>
          {Array.from({ length: LIMITS.variants }, (_, v) => (
            <button key={v} role="radio" aria-checked={p.avatar.variant === v} className={`pf-var${p.avatar.variant === v ? ' on' : ''}`} onClick={() => setP({ ...p, avatar: { ...p.avatar, variant: v } })}>
              <Avatar theme={p.avatar.theme} variant={v} seed={callsign} size={64} />
            </button>
          ))}
        </div>
      </section>

      <section className="pf-card pf-form">
        <h2>{t('About you', 'Σχετικά με εσάς')}</h2>
        {!session && (
          <label>{t('Callsign on this device', 'Ψευδώνυμο σε αυτή τη συσκευή')}
            <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="neo" />
          </label>
        )}
        <label>{t('Short bio', 'Σύντομο βιογραφικό')} <small>{p.bio.length}/{LIMITS.bio}</small>
          <textarea value={p.bio} maxLength={LIMITS.bio} rows={3} onChange={(e) => setP({ ...p, bio: e.target.value })} placeholder={t('Second-year student, I like puzzles and packets.', 'Φοιτητής/τρια δευτέρου έτους, μου αρέσουν οι γρίφοι και τα πακέτα.')} />
        </label>
        <label>{t('Hobbies (comma-separated)', 'Χόμπι (με κόμμα)')}
          <input value={hob} onChange={(e) => setHob(e.target.value)} placeholder={t('chess, hiking, retro games', 'σκάκι, πεζοπορία, ρετρό παιχνίδια')} />
        </label>
        <label>{t('Skills (comma-separated)', 'Δεξιότητες (με κόμμα)')}
          <input value={sk} onChange={(e) => setSk(e.target.value)} placeholder={t('Linux, Python, Wireshark', 'Linux, Python, Wireshark')} />
        </label>
        <p className="set-note">{t('Visible to your class. Use a callsign, not your real name, and keep it friendly.', 'Το βλέπει η τάξη σας. Χρησιμοποιήστε ψευδώνυμο, όχι το πραγματικό σας όνομα, και κρατήστε ευγενικό τόνο.')}</p>
        <div className="set-actions">
          {online && <button className="btn ghost" onClick={onOperators}>{t('Browse operators', 'Όλοι οι χειριστές')}</button>}
          <button ref={saveBtn} className="btn hot" onClick={submit}>{t('Save profile', 'Αποθήκευση προφίλ')}</button>
        </div>
        {msg && <div className="pf-msg" role="status">{msg}</div>}
      </section>
    </div>
  );
}

/** The class: everyone's card (online only). */
export function Operators({ me, onOpen }: { me?: string; onOpen: (callsign: string) => void }) {
  const t = useT();
  const { lang } = useLang();
  const pick = pickL(lang);
  const [list, setList] = useState<PlayerCard[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { fetchPlayers().then(setList, (e: Error) => setErr(e.message)); }, []);
  return (
    <div className="ranks">
      <h1>{t('Operators', 'Χειριστές')}</h1>
      {err && <p className="obj-wrong">{err}</p>}
      <div className="op-grid">
        {(list ?? []).map((c) => {
          const p = c.profile ? sanitizeProfile(c.profile) : blankProfile();
          return (
            <button key={c.callsign} className={`op-card${c.callsign === me ? ' me' : ''}`} onClick={() => onOpen(c.callsign)}>
              <Avatar theme={p.avatar.theme} variant={p.avatar.variant} seed={c.callsign} size={72} />
              <b>{c.callsign}{c.role === 'educator' && <span className="ptag edu">{t('educator', 'εκπαιδευτικός')}</span>}</b>
              <span className="op-rank">{pick(rankOf(c.xp).rank.name)} · {c.xp} XP</span>
              <span className="op-bio">{p.bio}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Someone else's profile card (online only). */
export function PlayerProfile({ callsign, onBack }: { callsign: string; onBack: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const pick = pickL(lang);
  const [c, setC] = useState<PlayerCard | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { fetchPlayer(callsign).then(setC, (e: Error) => setErr(e.message)); }, [callsign]);
  if (err) return <div className="ranks"><p className="obj-wrong">{err}</p><button className="btn ghost" onClick={onBack}>← {t('Operators', 'Χειριστές')}</button></div>;
  if (!c) return <div className="ranks"><p className="codex-sub">…</p></div>;
  const p = c.profile ? sanitizeProfile(c.profile) : blankProfile();
  return (
    <div className="profile">
      <section className="pf-card pf-hero">
        <Avatar theme={p.avatar.theme} variant={p.avatar.variant} seed={c.callsign} size={132} />
        <div className="pf-id">
          <span className="mp-eyebrow">{pick(rankOf(c.xp).rank.name)}{c.role === 'educator' ? ` · ${t('educator', 'εκπαιδευτικός')}` : ''}</span>
          <h1>{c.callsign}</h1>
          <p className="pf-bio">{p.bio || '—'}</p>
          <div className="pf-tags">{p.skills.map((s) => <span key={s} className="ptag skill">{s}</span>)}{p.hobbies.map((h) => <span key={h} className="ptag hobby">{h}</span>)}</div>
          <dl className="pf-kpi">
            <div><dt>XP</dt><dd>{c.xp}</dd></div>
            <div><dt>{t('Flags', 'Σημαίες')}</dt><dd>{c.solved}</dd></div>
            <div><dt>{t('Badges', 'Σήματα')}</dt><dd>{c.badges}/{BADGES.length}</dd></div>
          </dl>
          <button className="btn ghost" onClick={onBack}>← {t('Operators', 'Χειριστές')}</button>
        </div>
      </section>
    </div>
  );
}
