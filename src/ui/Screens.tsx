// Title, mission map, codex and the HUD bar.
import { useEffect, useMemo, useState } from 'react';
import { MISSIONS, isComplete, isUnlocked, key, maxXp } from '../game/missions';
import { BADGES } from '../game/badges';
import { RANKS, rankOf, totalXp, type Save } from '../game/progress';
import type { Mission } from '../game/types';
import { runLine } from '../nmap/scan';
import { useLang, useT } from '../app/i18n';
import { Radar, type RadarRun } from './Radar';
import { BadgeIcon } from './BadgeIcon';
import { SkButton } from './Sakuga';
import { localMode, serverUrl, setServerUrl } from '../game/cloud';
import { exportDevice, importDevice } from '../game/localServer';
import { exportRecord, importRecord } from '../game/analytics';
import { loadProfile, localName, storeLocalName, storeProfile } from '../game/profile';
import { applyTheme, loadTheme, type Theme } from '../app/theme';

const pickL = (lang: string) => (b: [string, string]) => (lang === 'el' ? b[1] : b[0]);

export function Hud({ save, title, onHome, onMap, onCodex, onRanks, onProfile, onChat, onEducator, educator, callsign, online, onAccount, liveAvail, onLive, onSettings }: {
  save: Save; title?: string; onHome: () => void; onMap: () => void; onCodex: () => void; onRanks: () => void;
  onProfile: () => void; onChat: () => void; onEducator: () => void; educator: boolean;
  callsign?: string; online: boolean; onAccount: () => void;
  liveAvail: string | null; onLive: () => void; onSettings: () => void;
}) {
  const t = useT();
  const { lang, setLang } = useLang();
  const pick = pickL(lang);
  const xp = totalXp(save);
  const { rank, next } = rankOf(xp);
  const pct = next ? (xp - rank.min) / (next.min - rank.min) : 1;
  const [fs, setFs] = useState(!!document.fullscreenElement);
  const [theme, setTheme] = useState<Theme>(loadTheme);
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  return (
    <header className="hud">
      <button className="hud-brand" onClick={onHome} aria-label="NmapLab">NMAP<i>LAB</i></button>
      <nav className="hud-nav">
        <button onClick={onMap}>{t('Missions', 'Αποστολές')}</button>
        <button onClick={onCodex}>{t('Codex', 'Κώδικας')}</button>
        <button onClick={onRanks}>{t('Leaderboard', 'Κατάταξη')}</button>
        <button onClick={onProfile}>{t('Profile', 'Προφίλ')}</button>
        {online && <button onClick={onChat}>{t('Chat', 'Συνομιλία')}</button>}
        <button onClick={onEducator} className={educator ? 'edu-on' : ''}>{t('Educator', 'Εκπαιδευτικός')}</button>
      </nav>
      {title && <span className="hud-title">{title}</span>}
      <div className="hud-rank" title={next ? t(`${next.min - xp} XP to ${next.name[0]}`, `${next.min - xp} XP ως ${next.name[1]}`) : ''}>
        <span className="hud-rank-name">{pick(rank.name)}</span>
        <span className="hud-xpbar"><i style={{ width: `${pct * 100}%` }} /></span>
        <span className="hud-xp">{xp} XP</span>
      </div>
      {online && (
        <button className="hud-callsign" onClick={onAccount} title={callsign ? t('Sign out', 'Αποσύνδεση') : t('Sign in', 'Σύνδεση')}>
          {callsign ? <>◉ {callsign}</> : t('Sign in', 'Σύνδεση')}
        </button>
      )}
      <span className="hud-badges" title={t('Badges', 'Σήματα')}>★ {save.badges.length}/{BADGES.length}</span>
      <button
        className={`hud-mode${save.settings.live && liveAvail ? ' live' : ''}`}
        onClick={onLive}
        disabled={!liveAvail}
        title={liveAvail
          ? t(`Live mode sends real packets to scanme.nmap.org with ${liveAvail}. The training range stays simulated.`, `Η ζωντανή λειτουργία στέλνει πραγματικά πακέτα στο scanme.nmap.org με ${liveAvail}. Το δίκτυο εκπαίδευσης παραμένει προσομοίωση.`)
          : t('Live mode needs the desktop app and nmap installed (nmap.org/download).', 'Η ζωντανή λειτουργία χρειάζεται την εφαρμογή επιφάνειας εργασίας και εγκατεστημένο nmap (nmap.org/download).')}
      >{save.settings.live && liveAvail ? 'LIVE' : 'SIM'}</button>
      <button className="hud-icon" onClick={() => { const n: Theme = theme === 'night' ? 'framework' : 'night'; applyTheme(n); setTheme(n); }} title={theme === 'night' ? t('Framework theme', 'Θέμα Framework') : t('Night theme', 'Νυχτερινό θέμα')}>{theme === 'night' ? '☀' : '☾'}</button>
      <button className="hud-icon" onClick={() => setLang(lang === 'el' ? 'en' : 'el')} title={t('Ελληνικά', 'English')}>{lang === 'el' ? 'EN' : 'ΕΛ'}</button>
      <button className="hud-icon" onClick={onSettings} title={t('Settings', 'Ρυθμίσεις')}>⚙</button>
      <button className="hud-icon" onClick={toggleFs} title={t('Full screen (F11)', 'Πλήρης οθόνη (F11)')}>{fs ? '⤡' : '⤢'}</button>
    </header>
  );
}

/** Attract mode: the radar keeps scanning scanme.nmap.org behind the title. */
function useAttract(): RadarRun | null {
  const scans = useMemo(() => ['nmap scanme.nmap.org', 'sudo nmap -sV -p 22,80,9929 scanme.nmap.org', 'sudo nmap -sn 10.10.10.0/24', 'sudo nmap -p- 10.10.10.66'].map((c) => runLine(c)), []);
  const [i, setI] = useState(0);
  const [start] = useState(() => performance.now() / 1000);
  useEffect(() => { const id = setInterval(() => setI((n) => n + 1), 6500); return () => clearInterval(id); }, []);
  return useMemo(() => ({ result: scans[i % scans.length], start: i === 0 ? start + 0.6 : performance.now() / 1000, duration: 3.2 }), [i, scans, start]);
}

export function Title({ save, onPlay, onMap }: { save: Save; onPlay: () => void; onMap: () => void }) {
  const t = useT();
  const run = useAttract();
  const started = save.done.length > 0;
  return (
    <div className="title">
      <div className="title-radar"><Radar run={run} target="scanme.nmap.org" label={{ up: t('up', 'ενεργοί'), ports: t('open', 'ανοιχτές'), firewall: t('FIREWALL', 'ΤΕΙΧΟΣ'), operator: t('you', 'εσείς') }} /></div>
      <div className="title-copy">
        <div className="wordmark" aria-label="NmapLab"><span>NMAP</span><span className="wm-lab">LAB</span></div>
        <p className="title-tag">{t('Network reconnaissance, one probe at a time.', 'Αναγνώριση δικτύων, ένα πακέτο τη φορά.')}</p>
        <p className="title-sub">{t(
          'Ten operations: scan scanme.nmap.org, the host the Nmap project keeps for practice, and a simulated training range; then switch sides, catch your own scans with Suricata and respond to the incident.',
          'Δέκα επιχειρήσεις: σαρώστε το scanme.nmap.org, τον υπολογιστή που διατηρεί το έργο Nmap για εξάσκηση, και ένα προσομοιωμένο δίκτυο εκπαίδευσης· μετά αλλάξτε πλευρά, πιάστε τις σαρώσεις σας με το Suricata και αντιμετωπίστε το περιστατικό.',
        )}</p>
        <div className="title-actions">
          <SkButton onClick={onPlay}>{started ? t('Continue', 'Συνέχεια') : t('Start operation 01', 'Έναρξη επιχείρησης 01')}</SkButton>
          <button className="btn ghost big" onClick={onMap}>{t('Mission map', 'Χάρτης αποστολών')}</button>
        </div>
        <p className="title-legal">{t('Scan only systems you own or have written permission to test.', 'Σαρώνετε μόνο συστήματα που σας ανήκουν ή έχετε γραπτή άδεια να ελέγξετε.')}</p>
      </div>
    </div>
  );
}

// Mission nodes laid out as a route across the map (percent coordinates).
// One slot per mission: eight red, two blue, then the evasion mission that joins both sides.
const NODES: [number, number][] = [[5, 72], [14, 40], [23, 66], [32, 30], [41, 62], [50, 26], [59, 58], [68, 24], [77, 60], [86, 30], [95, 64]];

export function MapScreen({ save, onLaunch }: { save: Save; onLaunch: (m: Mission) => void }) {
  const t = useT();
  const { lang } = useLang();
  const pick = pickL(lang);
  const firstOpen = MISSIONS.find((m) => isUnlocked(m, save.done) && !isComplete(m, save.done)) ?? MISSIONS[MISSIONS.length - 1];
  const [sel, setSel] = useState<Mission>(firstOpen);
  const xp = totalXp(save);
  const { rank, index } = rankOf(xp);
  const selUnlocked = isUnlocked(sel, save.done);
  const selDone = sel.objectives.filter((o) => save.done.includes(key(sel, o.id))).length;
  return (
    <div className="map">
      <div className="map-field">
        <svg className="map-links" viewBox="0 0 100 100" preserveAspectRatio="none">
          {NODES.slice(1).map(([x, y], i) => {
            const [x0, y0] = NODES[i];
            const lit = isComplete(MISSIONS[i], save.done);
            return <line key={i} x1={x0} y1={y0} x2={x} y2={y} className={lit ? 'lit' : ''} vectorEffect="non-scaling-stroke" />;
          })}
        </svg>
        {MISSIONS.map((m, i) => {
          const unlocked = isUnlocked(m, save.done), done = isComplete(m, save.done);
          const [x, y] = NODES[i];
          return (
            <button
              key={m.id}
              className={`node${unlocked ? '' : ' locked'}${done ? ' done' : ''}${sel === m ? ' sel' : ''}${m.side === 'blue' ? ' blue' : ''}`}
              style={{ left: `${x}%`, top: `${y}%` }}
              onClick={() => setSel(m)}
              onDoubleClick={() => unlocked && onLaunch(m)}
            >
              <svg className="node-hex" viewBox="0 0 80 70" aria-hidden="true">
                <polygon points="20,2 60,2 78,35 60,68 20,68 2,35" />
                <text x="40" y="44">{done ? '✓' : unlocked ? String(m.n).padStart(2, '0') : '—'}</text>
              </svg>
              <span className="node-name">{pick(m.codename)}</span>
            </button>
          );
        })}
      </div>
      <aside className="map-panel">
        <span className="mp-eyebrow">{t('Operation', 'Επιχείρηση')} {String(sel.n).padStart(2, '0')}</span>
        <h2>{pick(sel.codename)}</h2>
        <h3>{pick(sel.title)}</h3>
        <p>{pick(sel.blurb)}</p>
        <dl className="mp-stats">
          <div><dt>{t('Target', 'Στόχος')}</dt><dd>{sel.target}</dd></div>
          <div><dt>{t('Objectives', 'Στόχοι')}</dt><dd>{selDone}/{sel.objectives.length}</dd></div>
          <div><dt>XP</dt><dd>{sel.objectives.reduce((n, o) => n + o.xp, 0)}</dd></div>
        </dl>
        {selUnlocked
          ? <div className="mp-launch"><SkButton onClick={() => onLaunch(sel)}>{selDone ? t('Resume', 'Συνέχεια') : t('Launch', 'Εκκίνηση')}</SkButton></div>
          : <p className="mp-locked">{t('Complete the previous operation first.', 'Ολοκληρώστε πρώτα την προηγούμενη επιχείρηση.')}</p>}
        <div className="mp-operator">
          <span className="mp-eyebrow">{t('Operator', 'Χειριστής')}</span>
          <b className="mp-rank">{pick(rank.name)}</b>
          <span className="mp-rank-blurb">{pick(rank.blurb)}</span>
          <ol className="mp-ranks">{RANKS.map((r, i) => <li key={i} className={i <= index ? 'got' : ''} title={`${r.min} XP`} />)}</ol>
          <span className="mp-xp">{xp} / {maxXp} XP</span>
          <div className="mp-badges">
            {BADGES.map((b) => {
              const got = save.badges.includes(b.id);
              return <span key={b.id} className={`badge${got ? ' got' : ''}`} title={`${pick(b.name)}: ${pick(b.detail)}${got ? '' : ` (${t('locked', 'κλειδωμένο')})`}`}><BadgeIcon id={b.id} size={34} /></span>;
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}

export function Codex() {
  const t = useT();
  const { lang } = useLang();
  const pick = pickL(lang);
  return (
    <div className="codex">
      <h1>{t('Codex', 'Κώδικας')}</h1>
      <p className="codex-sub">{t('Every option and idea the operations use, in one place.', 'Κάθε επιλογή και ιδέα των επιχειρήσεων, συγκεντρωμένες.')}</p>
      <div className="codex-grid">
        {MISSIONS.map((m) => (
          <section key={m.id} className="codex-sec">
            <h2><span>{String(m.n).padStart(2, '0')}</span>{pick(m.codename)}</h2>
            <dl>{m.codex.map((c) => <div key={c.term}><dt><code>{c.term}</code></dt><dd>{pick(c.detail)}</dd></div>)}</dl>
          </section>
        ))}
      </div>
    </div>
  );
}

export function Settings({ save, update, callsign, onClose, onReset, onImport, onServer }: {
  save: Save; update: (fn: (s: Save) => void) => void; callsign?: string; onClose: () => void; onReset: () => void;
  onImport: (s: Save) => void; onServer: () => void;
}) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const [server, setServer] = useState(serverUrl);
  const [ioMsg, setIoMsg] = useState('');
  const name = callsign || localName() || 'operator';
  const exportFile = () => {
    const blob = new Blob([exportRecord({ callsign: name, save, profile: loadProfile() })], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `nmaplab-${name.replace(/[^\p{L}\p{N}_.-]/gu, '_')}.json`; a.click(); URL.revokeObjectURL(a.href);
    setIoMsg(t('Saved. Hand the file to your educator, or keep it as a backup.', 'Αποθηκεύτηκε. Δώστε το αρχείο στον/στην εκπαιδευτικό σας ή κρατήστε το ως αντίγραφο.'));
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    const r = importRecord(await f.text());
    if (typeof r === 'string') { setIoMsg(r); return; }
    onImport({ ...r.save, settings: save.settings });
    if (r.profile) storeProfile(r.profile);
    if (!callsign) storeLocalName(r.callsign);
    setIoMsg(t(`Progress of ${r.callsign} restored: ${r.save.done.length} objectives.`, `Επαναφέρθηκε η πρόοδος του ${r.callsign}: ${r.save.done.length} στόχοι.`));
  };
  const row = (k: 'sound' | 'shake' | 'effects', label: string) => (
    <label className="set-row"><input type="checkbox" checked={save.settings[k]} onChange={(e) => update((s) => { s.settings[k] = e.target.checked; })} /> {label}</label>
  );
  return (
    <div className="settings" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="set-card" onClick={(e) => e.stopPropagation()}>
        <h2>{t('Settings', 'Ρυθμίσεις')}</h2>
        {row('sound', t('Sound effects', 'Ηχητικά εφέ'))}
        {row('shake', t('Screen shake', 'Κούνημα οθόνης'))}
        {row('effects', t('Impact effects and lettering', 'Εφέ κρούσης και γράμματα'))}
        <p className="set-note">{t('Effects switch off by themselves when your system asks for reduced motion.', 'Τα εφέ σβήνουν μόνα τους όταν το σύστημά σας ζητά λιγότερη κίνηση.')}</p>
        <h3>{t('Your progress', 'Η πρόοδός σας')}</h3>
        <p className="set-note">{t('Progress is saved in this browser. Export it to move to another computer or to hand it in.', 'Η πρόοδος αποθηκεύεται σε αυτόν τον φυλλομετρητή. Εξαγάγετέ τη για να τη μεταφέρετε σε άλλον υπολογιστή ή να την παραδώσετε.')}</p>
        <div className="set-actions left">
          <button className="btn" onClick={exportFile}>{t('Export progress', 'Εξαγωγή προόδου')}</button>
          <label className="btn ghost">{t('Import progress…', 'Εισαγωγή προόδου…')}<input type="file" accept=".json,application/json" hidden onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
        </div>
        {ioMsg && <div className="pf-msg" role="status">{ioMsg}</div>}
        {localMode() && <>
          <h3>{t('This computer', 'Αυτός ο υπολογιστής')}</h3>
          <p className="set-note">{t('Accounts, leaderboard, profiles and chat of this computer live in this browser. Back them up before you clear the browser, and restore them on another computer.', 'Οι λογαριασμοί, η κατάταξη, τα προφίλ και η συνομιλία αυτού του υπολογιστή βρίσκονται σε αυτόν τον φυλλομετρητή. Κρατήστε αντίγραφο πριν καθαρίσετε τον φυλλομετρητή και επαναφέρετέ το σε άλλον υπολογιστή.')}</p>
          <div className="set-actions left">
            <button className="btn" onClick={() => {
              const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportDevice()], { type: 'application/json' }));
              a.download = `nmaplab-device-${new Date().toISOString().slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(a.href);
            }}>{t('Back up this computer', 'Αντίγραφο ασφαλείας')}</button>
            <label className="btn ghost">{t('Restore backup…', 'Επαναφορά αντιγράφου…')}<input type="file" accept=".json,application/json" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
              const n = importDevice(await f.text());
              setIoMsg(typeof n === 'string' ? n : t(`Restored ${n} operators. Sign in again.`, `Επαναφέρθηκαν ${n} χειριστές. Συνδεθείτε ξανά.`));
            }} /></label>
          </div>
        </>}
        <h3>{t('Class server', 'Διακομιστής τάξης')}</h3>
        <p className="set-note">{t(localMode() ? 'Optional: connect to a class server to share the leaderboard and chat with the whole class. Your educator gives you the address.' : 'For accounts, the class leaderboard and chat. Leave empty to play offline. Your educator gives you the address.', localMode() ? 'Προαιρετικά: συνδεθείτε σε διακομιστή τάξης για κοινή κατάταξη και συνομιλία με όλη την τάξη. Τη διεύθυνση τη δίνει ο/η εκπαιδευτικός.' : 'Για λογαριασμούς, κατάταξη τάξης και συνομιλία. Αφήστε το κενό για παιχνίδι εκτός σύνδεσης. Τη διεύθυνση τη δίνει ο/η εκπαιδευτικός.')}</p>
        <div className="set-actions left">
          <input className="set-input" value={server} onChange={(e) => setServer(e.target.value)} placeholder="https://nmaplab.onrender.com" aria-label={t('Class server', 'Διακομιστής τάξης')} />
          <button className="btn ghost" onClick={() => { setServerUrl(server); onServer(); }}>{t('Connect', 'Σύνδεση')}</button>
        </div>
        <div className="set-actions">
          {confirm
            ? <button className="btn danger" onClick={() => { onReset(); setConfirm(false); }}>{t('Erase all progress', 'Διαγραφή όλης της προόδου')}</button>
            : <button className="btn ghost" onClick={() => setConfirm(true)}>{t('Reset progress…', 'Επαναφορά προόδου…')}</button>}
          <button className="btn" onClick={onClose}>{t('Done', 'Τέλος')}</button>
        </div>
      </div>
    </div>
  );
}
