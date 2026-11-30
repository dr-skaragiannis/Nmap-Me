import { useCallback, useEffect, useRef, useState } from 'react';
import type { Mission, Objective } from '../game/types';
import { MISSIONS, isComplete, key } from '../game/missions';
import { award, rankOf, totalXp, type Save } from '../game/progress';
import { BADGES } from '../game/badges';
import { checkFlag } from '../game/check';
import { newShell, type Shell } from '../nmap/shell';
import { runBlue } from '../blue/ctx';
import type { RunCtx } from '../game/types';
import { Soc, type WireRun } from './Soc';
import { liveEligible, runLive } from '../nmap/live';
import { useLang, useT } from '../app/i18n';
import { Radar, type RadarRun } from './Radar';
import { Terminal, type TermLine } from './Terminal';
import { Objectives } from './Objectives';
import { Briefing } from './Briefing';
import * as fx from './fx';
import { SkButton, SkProgress, SkToast, type ToastHandle } from './Sakuga';

const TECH_LABEL: Record<string, string> = { sS: 'SYN Stealth Scan', sT: 'Connect Scan', sU: 'UDP Scan', sA: 'ACK Scan', sF: 'FIN Scan', sN: 'NULL Scan', sX: 'XMAS Scan' };

// One shell per session, so files saved with -oN survive switching missions.
let SHELL: Shell | null = null;

export function MissionScreen({ mission, save, update, live, onMap, onNext }: {
  mission: Mission;
  save: Save;
  update: (fn: (s: Save) => void) => void;
  /** Live mode switched on and nmap available. */
  live: boolean;
  onMap: () => void;
  onNext: (m: Mission) => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const pick = (b: [string, string]) => (lang === 'el' ? b[1] : b[0]);
  SHELL ??= newShell();
  const shell = SHELL;
  const [lines, setLines] = useState<TermLine[]>(() => [{ kind: 'sys', text: t(
    `OP ${String(mission.n).padStart(2, '0')} · ${mission.codename[0]} · target ${mission.target}\nType help for commands. Tab completes names, ↑ recalls history.`,
    `ΕΠΙΧ. ${String(mission.n).padStart(2, '0')} · ${mission.codename[1]} · στόχος ${mission.target}\nΓράψτε help για τις εντολές. Το Tab συμπληρώνει ονόματα, το ↑ φέρνει προηγούμενες εντολές.`,
  ) }]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ label: string; pct: number }>();
  // The storm-cloud bar over the radar: set per scan, kept at 1 for a moment after it lands.
  const [scanPct, setScanPct] = useState<number>();
  const [wire, setWire] = useState<WireRun | null>(null);
  const [version, setVersion] = useState(0);
  const blue = mission.side === 'blue';
  const [run, setRun] = useState<RadarRun | null>(null);
  const [brief, setBrief] = useState(() => !save.briefed.includes(mission.id));
  const [finished, setFinished] = useState(false);
  const radarBox = useRef<HTMLDivElement>(null);
  const toast = useRef<ToastHandle>(null);
  const saveRef = useRef(save);
  /** Real nmap output from live mode, for flags whose answer depends on the student's network. */
  const liveOutputs = useRef<string[]>([]);
  saveRef.current = save;

  const closeBrief = useCallback(() => {
    setBrief(false);
    update((s) => { if (!s.briefed.includes(mission.id)) s.briefed.push(mission.id); });
  }, [mission.id, update]);

  const objEl = (o: Objective) => document.querySelector(`[data-obj="${o.id}"]`) ?? document.body;

  const complete = useCallback((o: Objective) => {
    const k = key(mission, o.id);
    if (saveRef.current.done.includes(k)) return;
    update((s) => {
      if (s.done.includes(k)) return;
      s.done.push(k);
      s.xp[k] = award(o.xp, s.hinted.includes(k), s.revealed.includes(k));
    });
    // Let React paint the card in its solved state before the effect lands on it.
    requestAnimationFrame(() => fx.solved(objEl(o)));
  }, [mission, update]);

  // Mission complete when every objective is done (checked after each save change).
  const wasComplete = useRef(isComplete(mission, save.done));
  useEffect(() => {
    const now = isComplete(mission, save.done);
    if (now && !wasComplete.current) {
      wasComplete.current = true;
      setTimeout(() => { setFinished(true); requestAnimationFrame(() => fx.missionComplete(document.querySelector('.mc-card') ?? document.body)); }, 900);
    }
  }, [save.done, mission]);

  const awardBadges = (ctx: Parameters<(typeof BADGES)[number]['test']>[0]) => {
    for (const b of BADGES) {
      if (saveRef.current.badges.includes(b.id)) continue;
      let ok = false;
      try { ok = b.test(ctx); } catch { ok = false; }
      if (!ok) continue;
      update((s) => { if (!s.badges.includes(b.id)) s.badges.push(b.id); });
      setLines((l) => [...l, { kind: 'sys', text: `★ ${t('Badge unlocked', 'Νέο σήμα')}: ${pick(b.name)} — ${pick(b.detail)}` }]);
      setTimeout(() => toast.current?.show(`★ ${pick(b.name)}`), 700);
      setTimeout(() => fx.badge(document.querySelector('.hud-badges') ?? document.body), 500);
    }
  };

  const submit = async (line: string) => {
    if (!line.trim()) { setLines((l) => [...l, { kind: 'cmd', text: '' }]); return; }
    setLines((l) => [...l, { kind: 'cmd', text: line }]);
    const { out, ctx } = runBlue(shell, line);
    setVersion((v) => v + 1);
    // Objectives see the same context the tests build: the scan plus the blue-team state.
    const checkObjectives = (wasLive: boolean) => {
      const c: RunCtx = { ...ctx, live: wasLive };
      for (const o of mission.objectives) {
        if (!o.run || saveRef.current.done.includes(key(mission, o.id))) continue;
        let ok = false;
        try { ok = o.run(c); } catch { ok = false; }
        if (ok) complete(o);
      }
    };
    if (out.clear) { setLines([]); return; }
    if (!out.scan) {
      if (out.text) setLines((l) => [...l, { kind: 'out', text: out.text }]);
      awardBadges({ line, live: false, text: out.text });
      checkObjectives(false);
      return;
    }
    const scan = out.scan;
    if (!scan.ok) {
      setLines((l) => [...l, { kind: 'out', text: out.text }]);
      fx.failed(radarBox.current ?? document.body);
      checkObjectives(false);
      return;
    }

    update((s) => { s.stats.scans++; });
    const goLive = live && liveEligible(scan.opts);
    const duration = Math.min(5, Math.max(1.3, 1.2 + Math.log10(1 + scan.seconds) * 1.1));
    const start = performance.now() / 1000;
    setRun({ result: scan, start, duration });
    if (out.packets?.length) setWire({ packets: out.packets, alerts: out.alerts ?? [], start, duration });
    if (out.alerts?.length && radarBox.current) { const el = radarBox.current; setTimeout(() => fx.alertFired(el, out.alerts!.length), duration * 600); }
    setBusy(true);
    if (radarBox.current) { fx.launch(radarBox.current); if (scan.seconds > 60) fx.rumble(radarBox.current); }
    const techs = [...new Set((scan.opts?.techniques.length ? scan.opts.techniques : [scan.opts?.privileged ? 'sS' : 'sT']))];
    const label = scan.opts?.discovery === 'sn' ? 'Ping Scan' : TECH_LABEL[techs[0]] ?? 'Scan';
    setScanPct(0);
    const tick = setInterval(() => {
      const pct = Math.min(1, (performance.now() / 1000 - start) / duration);
      setScanPct(pct);
      const remain = scan.seconds * (1 - pct);
      setProgress({ label: `${goLive ? '[LIVE] ' : ''}${label} Timing: About ${(pct * 100).toFixed(2)}% done; ${remain >= 1 ? `≈${fmtDur(remain)} ${t('remaining (simulated time)', 'απομένουν (προσομοιωμένος χρόνος)')}` : ''}`, pct });
    }, 80);
    const liveText = goLive ? runLive(out.nmapArgv!).then((s) => ({ ok: true, s }), (e) => ({ ok: false, s: String(e) })) : null;
    await new Promise((r) => setTimeout(r, duration * 1000));
    let shown = out.text;
    let wasLive = false;
    if (liveText) {
      setProgress({ label: t('[LIVE] waiting for the real nmap…', '[LIVE] αναμονή για το πραγματικό nmap…'), pct: 1 });
      const lr = await liveText;
      if (lr.ok) { shown = lr.s.trimEnd(); wasLive = true; liveOutputs.current.push(shown); update((s) => { s.stats.live++; }); }
      else shown = `${t('Live scan refused', 'Η ζωντανή σάρωση απορρίφθηκε')}: ${lr.s}\n${t('Simulated result:', 'Αποτέλεσμα προσομοίωσης:')}\n${out.text}`;
    }
    clearInterval(tick);
    setProgress(undefined);
    setScanPct(1);
    setTimeout(() => setScanPct((v) => (v === 1 ? undefined : v)), 2600);
    setBusy(false);
    setLines((l) => [...l, { kind: wasLive ? 'live' : 'out', text: shown }]);
    fx.scanDone(radarBox.current ?? document.body, scan.hosts.reduce((n, h) => n + h.open.length, 0));
    checkObjectives(wasLive);
    awardBadges({ line, scan, live: wasLive, text: shown });
  };

  const onFlag = (o: Objective, input: string, el: HTMLElement) => {
    const ok = checkFlag(o, input, liveOutputs.current);
    if (ok) { update((s) => { s.stats.flags++; }); complete(o); }
    else { update((s) => { s.stats.wrong++; }); fx.failed(el); }
    return ok;
  };
  const onHint = (o: Objective) => update((s) => { const k = key(mission, o.id); if (!s.hinted.includes(k)) s.hinted.push(k); });
  const onReveal = (o: Objective) => update((s) => { const k = key(mission, o.id); if (!s.revealed.includes(k)) s.revealed.push(k); });

  const missionXp = mission.objectives.reduce((n, o) => n + (save.xp[key(mission, o.id)] ?? 0), 0);
  const nextMission = MISSIONS[mission.n];
  const { rank } = rankOf(totalXp(save));

  return (
    <div className="op">
      <aside className="op-side">
        <div className="op-title">
          <span className="op-n">{t('OP', 'ΕΠΙΧ.')} {String(mission.n).padStart(2, '0')}</span>
          <h1>{pick(mission.codename)}</h1>
          <p>{pick(mission.title)}</p>
          <button className="btn ghost small" onClick={() => setBrief(true)}>{t('Briefing', 'Ενημέρωση')}</button>
        </div>
        <Objectives mission={mission} save={save} onFlag={onFlag} onHint={onHint} onReveal={onReveal} />
      </aside>
      <section className="op-main">
        <div className="radar-box" ref={radarBox}>
          {blue ? (
            <Soc shell={shell} run={wire} version={version} onRulesSaved={(text, ok) => {
              setVersion((v) => v + 1);
              setLines((l) => [...l, { kind: 'sys', text: ok ? t('local.rules saved and loaded.', 'Το local.rules αποθηκεύτηκε και φορτώθηκε.') : t('local.rules has errors: fix them and save again.', 'Το local.rules έχει σφάλματα: διορθώστε τα και αποθηκεύστε ξανά.') }]);
              if (ok) submit('suricata -T -S local.rules');
              void text;
            }} />
          ) : <Radar
            run={run}
            target={mission.target}
            onLit={(x, y, first) => fx.portOpen(x, y, first)}
            label={{ up: t('up', 'ενεργοί'), ports: t('open', 'ανοιχτές'), firewall: t('FIREWALL', 'ΤΕΙΧΟΣ ΠΡΟΣΤΑΣΙΑΣ'), operator: t('you', 'εσείς') }}
          />}
          {!blue && <div className="radar-legend">
            <span className="lg open">open</span><span className="lg closed">closed</span><span className="lg filt">filtered</span><span className="lg probe">{t('probe', 'πακέτο')}</span>
          </div>}
          {live && <div className="live-tag">LIVE · scanme.nmap.org</div>}
          {scanPct !== undefined && !blue && (
            <div className="radar-progress">
              <SkProgress value={scanPct} label={t('Scan progress', 'Πρόοδος σάρωσης')} doneLabel={t('Scan complete ✓', 'Η σάρωση ολοκληρώθηκε ✓')} />
            </div>
          )}
        </div>
        <Terminal
          lines={lines}
          busy={busy}
          progress={progress}
          onSubmit={submit}
          onClear={() => setLines([])}
          history={shell.history}
          files={Object.keys(shell.files)}
          placeholder={blue ? 'sudo nmap 10.10.10.66' : 'nmap scanme.nmap.org'}
          live={live}
        />
      </section>
      <SkToast ref={toast} />
      {brief && <Briefing mission={mission} onClose={closeBrief} />}
      {finished && (
        <div className="mission-complete" role="dialog" aria-modal="true">
          <div className="mc-card">
            <span className="mc-eyebrow">{t('Operation complete', 'Η επιχείρηση ολοκληρώθηκε')}</span>
            <h2>{pick(mission.codename)}</h2>
            <div className="mc-xp"><b>+{missionXp}</b> XP</div>
            <div className="mc-rank">{t('Rank', 'Βαθμός')}: <b>{pick(rank.name)}</b></div>
            {!nextMission && <p className="mc-final">{t(
              'All eight operations complete. Keep practising on scanme.nmap.org, and only ever scan with permission.',
              'Ολοκληρώσατε και τις οκτώ επιχειρήσεις. Συνεχίστε την εξάσκηση στο scanme.nmap.org, και σαρώνετε πάντα μόνο με άδεια.',
            )}</p>}
            <div className="mc-actions">
              <button className="btn ghost" onClick={() => setFinished(false)}>{t('Stay here', 'Μείνετε εδώ')}</button>
              <button className="btn ghost" onClick={onMap}>{t('Mission map', 'Χάρτης αποστολών')}</button>
              {nextMission && <SkButton onClick={() => onNext(nextMission)}>{`${t('Next', 'Επόμενη')}: ${pick(nextMission.codename)}`}</SkButton>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function fmtDur(s: number) {
  if (s < 60) return `${s.toFixed(0)} s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`;
  return `${(s / 86400).toFixed(1)} d`;
}
