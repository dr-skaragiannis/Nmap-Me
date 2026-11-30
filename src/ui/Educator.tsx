// The educator view: class statistics, scoreboard and charts. Online it reads the class
// from the server (educators only); offline it reads progress files students exported.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { claimEducator, fetchClass, localMode, type Session } from '../game/cloud';
import { deviceHasEducator } from '../game/localServer';
import { classStats, importRecord, missionAxes, sanitizeSave, type PlayerRecord } from '../game/analytics';
import { MISSIONS } from '../game/missions';
import { blankProfile, sanitizeProfile } from '../game/profile';
import { rankOf } from '../game/progress';
import { useLang, useLocale, useT } from '../app/i18n';
import { Avatar } from './Avatar';
import { BarChart, HeatStrip, ScatterChart, SpiderChart } from './charts';

const ROSTER = 'nmaplab:roster';
const loadRoster = (): PlayerRecord[] => {
  try { const a = JSON.parse(localStorage.getItem(ROSTER) || '[]'); return Array.isArray(a) ? a.map((r) => ({ ...r, save: sanitizeSave(r.save), profile: r.profile ? sanitizeProfile(r.profile) : undefined })) : []; } catch { return []; }
};
const storeRoster = (r: PlayerRecord[]) => { try { localStorage.setItem(ROSTER, JSON.stringify(r)); } catch { /* session only */ } };
const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)}%`);

export function Educator({ session, online, onSignIn }: { session: Session | null; online: boolean; onSignIn: () => void }) {
  const t = useT();
  const [roleTick, setRoleTick] = useState(0);
  const serverMode = online && session?.role === 'educator';
  const device = localMode();
  // live: the class from the server (or this device); roster: progress files imported from other computers.
  const [live, setLive] = useState<PlayerRecord[]>([]);
  const [roster, setRoster] = useState<PlayerRecord[]>(loadRoster);
  const [err, setErr] = useState('');
  const [when, setWhen] = useState<Date | null>(null);

  useEffect(() => {
    if (!serverMode || !session) { setLive([]); return; }
    const pull = () => fetchClass(session).then((rows) => {
      setLive(rows.map((r) => ({ callsign: r.callsign, save: sanitizeSave(r.save), profile: r.profile ? sanitizeProfile(r.profile) : undefined, updated: r.updated_at })));
      setWhen(new Date()); setErr('');
    }, (e: Error) => setErr(e.message));
    pull();
    const id = setInterval(pull, device ? 5000 : 20000);
    return () => clearInterval(id);
  }, [serverMode, session, roleTick, device]);

  const importFiles = async (files: FileList | null) => {
    if (!files) return;
    const next = [...roster], bad: string[] = [];
    for (const f of Array.from(files)) {
      const r = importRecord(await f.text());
      if (typeof r === 'string') { bad.push(`${f.name}: ${r}`); continue; }
      const i = next.findIndex((x) => x.callsign.toLowerCase() === r.callsign.toLowerCase());
      if (i >= 0) next[i] = r; else next.push(r);
    }
    setRoster(next); storeRoster(next); setErr(bad.join(' · '));
  };
  const remove = (callsign: string) => { const next = roster.filter((r) => r.callsign !== callsign); setRoster(next); storeRoster(next); };
  const liveNames = new Set(live.map((r) => r.callsign.toLowerCase()));
  const records = [...live, ...roster.filter((r) => !liveNames.has(r.callsign.toLowerCase()))];
  const imported = new Set(roster.filter((r) => !liveNames.has(r.callsign.toLowerCase())).map((r) => r.callsign));
  const source = serverMode
    ? (device ? t('This device · live', 'Αυτή η συσκευή · ζωντανά') : t('Class server · live', 'Διακομιστής τάξης · ζωντανά'))
    : t('Imported progress files', 'Εισαγμένα αρχεία προόδου');

  return (
    <div className="edu-view">
      <header className="edu-h">
        <div>
          <span className="mp-eyebrow">{source}{serverMode && roster.length ? ` + ${roster.length} ${t('imported', 'εισαγμένα')}` : ''}</span>
          <h1>{t('Educator view', 'Προβολή εκπαιδευτικού')}</h1>
          {when && <span className="codex-sub">{t('Updated', 'Ενημέρωση')} {when.toLocaleTimeString()} · {device ? t('refreshes every 5 s', 'ανανέωση κάθε 5 δ.') : t('refreshes every 20 s', 'ανανέωση κάθε 20 δ.')}</span>}
        </div>
        <div className="edu-import">
          <label className="btn">{t('Import student files…', 'Εισαγωγή αρχείων φοιτητών…')}
            <input type="file" accept=".json,application/json" multiple hidden onChange={(e) => { importFiles(e.target.files); e.target.value = ''; }} />
          </label>
          {roster.length > 0 && <button className="btn ghost" onClick={() => { setRoster([]); storeRoster([]); }}>{t('Clear imported', 'Καθαρισμός εισαγμένων')}</button>}
        </div>
      </header>
      {online && session && session.role !== 'educator' && <Claim session={session} device={device} onDone={() => setRoleTick((n) => n + 1)} />}
      {online && !session && <p className="codex-sub">{device
        ? t('Educators: sign in on this computer, then enter the educator code to see every operator of this device live. Students on other computers hand in their progress files.', 'Εκπαιδευτικοί: συνδεθείτε σε αυτόν τον υπολογιστή και δώστε τον κωδικό εκπαιδευτικού για να βλέπετε ζωντανά όλους τους χειριστές της συσκευής. Οι φοιτητές σε άλλους υπολογιστές παραδίδουν τα αρχεία προόδου τους.')
        : t('Educators: sign in, then enter the educator code to see the whole class live.', 'Εκπαιδευτικοί: συνδεθείτε και δώστε τον κωδικό εκπαιδευτικού για να βλέπετε όλη την τάξη ζωντανά.')} <button className="link" onClick={onSignIn}>{t('Sign in', 'Σύνδεση')}</button></p>}
      {!online && <p className="codex-sub">{t(
        'Offline: students export their progress (Settings → Export progress) and you import the files here. They stay in this browser.',
        'Εκτός σύνδεσης: οι φοιτητές εξάγουν την πρόοδό τους (Ρυθμίσεις → Εξαγωγή προόδου) και εσείς εισάγετε τα αρχεία εδώ. Μένουν σε αυτόν τον φυλλομετρητή.',
      )}</p>}
      {err && <div className="obj-wrong">{err}</div>}
      {records.length ? <Dashboard records={records} onRemove={(c) => imported.has(c) && remove(c)} removable={imported} /> : <p className="edu-empty">{t('No students yet.', 'Δεν υπάρχουν φοιτητές ακόμη.')}</p>}
    </div>
  );
}

function Claim({ session, device, onDone }: { session: Session; device: boolean; onDone: () => void }) {
  const t = useT();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    try { await claimEducator(session, code); onDone(); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <form className="edu-claim" onSubmit={submit}>
      <label>{t('Educator code', 'Κωδικός εκπαιδευτικού')}<input type="password" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" /></label>
      <button className="btn">{t('Unlock', 'Ξεκλείδωμα')}</button>
      {err && <span className="obj-wrong">{err}</span>}
      {device && <span className="set-note">{deviceHasEducator()
        ? t('This computer already has an educator code.', 'Αυτός ο υπολογιστής έχει ήδη κωδικό εκπαιδευτικού.')
        : t('No educator on this computer yet: the code you type now becomes its educator code.', 'Δεν υπάρχει ακόμη εκπαιδευτικός σε αυτόν τον υπολογιστή: ο κωδικός που θα γράψετε γίνεται ο κωδικός του.')}</span>}
    </form>
  );
}

function Dashboard({ records, onRemove, removable }: { records: PlayerRecord[]; onRemove?: (callsign: string) => void; removable?: Set<string> }) {
  const t = useT();
  const { lang } = useLang();
  const locale = useLocale();
  const pick = (b: [string, string]) => (lang === 'el' ? b[1] : b[0]);
  const cs = useMemo(() => classStats(records), [records]);
  const [focus, setFocus] = useState<string>(cs.players[0]?.callsign ?? '');
  const sel = cs.players.find((p) => p.callsign === focus) ?? cs.players[0];
  const prof = (c: string) => records.find((r) => r.callsign === c)?.profile ?? blankProfile();
  const axes = missionAxes.map((a) => pick(a.label).split(' ')[0]);
  const hardest = [...cs.objectives].filter(() => cs.totals.players > 0).sort((a, b) => a.solved - b.solved || b.helped - a.helped).slice(0, 6);
  const csv = () => {
    const head = ['callsign', 'xp', 'flags', 'accuracy', 'helped', 'scans', 'badges', ...MISSIONS.map((m) => `op${m.n}`)];
    const rows = cs.players.map((p) => [p.callsign, p.xp, p.solved, p.accuracy === null ? '' : p.accuracy.toFixed(2), p.helped, p.scans, p.badges, ...p.missions.map((v) => v.toFixed(2))]);
    const blob = new Blob([[head, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'nmaplab-class.csv'; a.click(); URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <div className="edu-kpis">
        <div className="kpi"><span>{t('Students', 'Φοιτητές')}</span><b>{cs.totals.players}</b></div>
        <div className="kpi"><span>{t('Average XP', 'Μέσο XP')}</span><b>{cs.totals.avgXp}</b><small>/ {cs.totals.maxXp}</small></div>
        <div className="kpi"><span>{t('Flags captured', 'Σημαίες')}</span><b>{cs.totals.solves}</b></div>
        <div className="kpi"><span>{t('Flag accuracy', 'Ακρίβεια σημαιών')}</span><b>{pct(cs.totals.accuracy)}</b></div>
        <div className="kpi"><span>{t('Finished all', 'Ολοκλήρωσαν όλα')}</span><b>{cs.players.filter((p) => p.missions.every((v) => v === 1)).length}</b></div>
      </div>

      <div className="edu-grid">
        <section className="edu-card wide">
          <h2>{t('Scoreboard', 'Πίνακας βαθμολογίας')}</h2>
          <div className="lb-wrap">
            <table className="lb">
              <thead><tr><th>#</th><th>{t('Operator', 'Χειριστής')}</th><th>XP</th><th>{t('Rank', 'Βαθμός')}</th><th>{t('Flags', 'Σημαίες')}</th><th>{t('Accuracy', 'Ακρίβεια')}</th><th>{t('With help', 'Με βοήθεια')}</th><th>{t('Progress', 'Πρόοδος')}</th><th>{t('Last seen', 'Τελευταία')}</th>{removable?.size ? <th /> : null}</tr></thead>
              <tbody>
                {cs.players.map((p, i) => {
                  const pr = prof(p.callsign);
                  return (
                    <tr key={p.callsign} className={p.callsign === sel?.callsign ? 'me' : ''} onClick={() => setFocus(p.callsign)}>
                      <td>{i + 1}</td>
                      <td className="lb-op"><Avatar theme={pr.avatar.theme} variant={pr.avatar.variant} seed={p.callsign} size={28} /> {p.callsign}</td>
                      <td>{p.xp}</td><td>{pick(rankOf(p.xp).rank.name)}</td><td>{p.solved}</td><td>{pct(p.accuracy)}</td><td>{p.helped}</td>
                      <td><span className="mini-bars">{p.missions.map((v, j) => <i key={j} style={{ '--v': v } as React.CSSProperties} title={`${MISSIONS[j].n}: ${Math.round(v * 100)}%`} />)}</span></td>
                      <td>{p.updated ? new Date(p.updated).toLocaleDateString(locale) : '–'}</td>
                      {removable?.size ? <td>{removable.has(p.callsign) && onRemove && <button className="link" title="imported file" onClick={(e) => { e.stopPropagation(); onRemove(p.callsign); }}>✕</button>}</td> : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="set-actions"><button className="btn ghost" onClick={csv}>{t('Download CSV', 'Λήψη CSV')}</button></div>
        </section>

        <section className="edu-card">
          <h2>{t('Skill profile', 'Προφίλ δεξιοτήτων')}</h2>
          <p className="codex-sub">{t('Share of each operation completed. Click a row in the scoreboard to compare a student.', 'Ποσοστό ολοκλήρωσης ανά επιχείρηση. Πατήστε μια γραμμή του πίνακα για σύγκριση φοιτητή.')}</p>
          <SpiderChart axes={axes} series={[{ name: t('Class average', 'Μέσος όρος τάξης'), values: cs.missionAvg, slot: 1 }, ...(sel ? [{ name: sel.callsign, values: sel.missions, slot: 2 as const }] : [])]} />
        </section>

        <section className="edu-card">
          <h2>{t('Students who finished each operation', 'Φοιτητές που ολοκλήρωσαν κάθε επιχείρηση')}</h2>
          <BarChart data={MISSIONS.map((m, i) => ({ label: String(m.n).padStart(2, '0'), value: cs.missionDone[i], note: pick(m.codename) }))} max={cs.totals.players} />
        </section>

        <section className="edu-card">
          <h2>{t('XP against flag accuracy', 'XP σε σχέση με την ακρίβεια')}</h2>
          <p className="codex-sub">{t('Low accuracy with high XP: guessing. High accuracy with low XP: careful but stuck.', 'Χαμηλή ακρίβεια με υψηλό XP: μαντεψιές. Υψηλή ακρίβεια με χαμηλό XP: προσεκτικοί αλλά κολλημένοι.')}</p>
          <ScatterChart xLabel="XP" yLabel={t('accuracy', 'ακρίβεια')} xMax={Math.max(100, ...cs.players.map((p) => p.xp))} yMax={1} yFmt={(v) => `${Math.round(v * 100)}%`}
            points={cs.players.filter((p) => p.accuracy !== null).map((p) => ({ id: p.callsign, label: p.callsign, x: p.xp, y: p.accuracy!, hi: p.callsign === sel?.callsign }))} />
        </section>

        <section className="edu-card">
          <h2>{t('Hardest flags', 'Οι πιο δύσκολες σημαίες')}</h2>
          <ol className="hard">
            {hardest.map((o) => (
              <li key={o.key}><span className="hard-op">{String(o.mission).padStart(2, '0')}</span><span>{pick(o.title)}</span>
                <b>{o.solved}/{cs.totals.players}</b><small>{o.helped ? t(`${o.helped} with help`, `${o.helped} με βοήθεια`) : ''}</small></li>
            ))}
          </ol>
        </section>

        <section className="edu-card wide">
          <h2>{t('Every objective: share of the class that solved it', 'Κάθε στόχος: ποσοστό της τάξης που τον έλυσε')}</h2>
          <HeatStrip rows={MISSIONS.map((m) => ({
            group: `${String(m.n).padStart(2, '0')} ${pick(m.codename)}`,
            cells: cs.objectives.filter((o) => o.mission === m.n).map((o) => ({ label: pick(o.title), value: cs.totals.players ? o.solved / cs.totals.players : 0, note: `${o.solved}/${cs.totals.players}${o.helped ? ` · ${o.helped} ${t('with help', 'με βοήθεια')}` : ''}` })),
          }))} />
        </section>
      </div>
    </>
  );
}
