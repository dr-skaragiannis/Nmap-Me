// The SOC console for blue missions: the wire (every packet of the last range
// scan passing the Suricata sensor), the rule editor, and the logs it writes.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Packet } from '../blue/traffic';
import { parseRules, validateOutput, type Alert } from '../blue/suricata';
import { EVE_PATH, FAST_PATH, type Shell } from '../nmap/shell';
import { RANGE } from '../nmap/hosts';
import { useT } from '../app/i18n';

export interface WireRun { packets: Packet[]; alerts: Alert[]; start: number; duration: number }

const TAU = Math.PI * 2;
/** Colour per packet kind, from CSS variables so both themes work. */
function kindOf(p: Packet): { key: string; label: string } {
  if (p.proto === 'ICMP') return { key: 'icmp', label: p.icmp ? `ICMP ${p.icmp.type}/${p.icmp.code}` : 'ICMP' };
  if (p.proto === 'UDP') return { key: 'udp', label: 'UDP' };
  const f = p.flags ?? '';
  if (p.payload && /Nmap Scripting Engine/i.test(p.payload)) return { key: 'nse', label: 'HTTP NSE' };
  if (f === '') return { key: 'null', label: 'NULL' };
  if (/F/.test(f) && /P/.test(f) && /U/.test(f)) return { key: 'xmas', label: f };
  if (f === 'S') return { key: 'syn', label: 'S' };
  if (f === 'SA') return { key: 'synack', label: 'SA' };
  if (/R/.test(f)) return { key: 'rst', label: f };
  if (f === 'F') return { key: 'fin', label: 'F' };
  return { key: 'other', label: f };
}
const VARS: Record<string, string> = {
  syn: '--hot', synack: '--cyan', rst: '--rose', xmas: '--amber', fin: '--amber', null: '--violet', udp: '--unf', icmp: '--mint', nse: '--ink', other: '--dim',
};

function Wire({ run }: { run: WireRun | null }) {
  const t = useT();
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d')!;
    let w = 0, h = 0, dpr = 1, raf = 0;
    const ro = new ResizeObserver(() => {
      const r = cv.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
      w = r.width; h = r.height; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    });
    ro.observe(cv);
    const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    let flares: { x: number; y: number; t0: number; text: string }[] = [];
    let seen: WireRun | null = null;
    let fired = 0;
    const frame = (ms: number) => {
      const now = ms / 1000, r = live.current;
      if (r !== seen) { seen = r; flares = []; fired = 0; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const ax = 70, sx = w * 0.42, hx = w - 150;
      const lanes = RANGE.map((host, i) => ({ ip: host.ip, name: host.name!, y: 40 + (i + 0.5) * ((h - 70) / RANGE.length) }));
      const midY = h / 2;
      // lanes and nodes
      g.strokeStyle = css('--line'); g.lineWidth = 1;
      for (const l of lanes) { g.beginPath(); g.moveTo(sx, midY); g.lineTo(hx, l.y); g.stroke(); }
      g.beginPath(); g.moveTo(ax, midY); g.lineTo(sx, midY); g.stroke();
      g.font = '600 12px "JetBrains Mono", monospace'; g.textBaseline = 'middle';
      for (const l of lanes) {
        g.fillStyle = css('--deck'); g.strokeStyle = css('--line-2'); g.lineWidth = 1.5;
        g.beginPath(); g.rect(hx, l.y - 13, 140, 26); g.fill(); g.stroke();
        g.fillStyle = css('--ink'); g.textAlign = 'left'; g.fillText(l.name.replace('.range.lab', ''), hx + 10, l.y);
      }
      g.fillStyle = css('--hot'); g.beginPath(); g.arc(ax, midY, 10, 0, TAU); g.fill();
      g.fillStyle = css('--ink'); g.textAlign = 'center'; g.fillText(t('attacker', 'επιτιθέμενος'), ax, midY + 26);
      // the sensor: a hexagon that flares on alerts
      const hot = flares.some((f) => now - f.t0 < 0.4);
      g.fillStyle = css('--deck'); g.strokeStyle = hot ? css('--hot') : css('--cyan'); g.lineWidth = hot ? 4 : 2.5;
      g.beginPath(); for (let i = 0; i <= 6; i++) { const a = (i / 6) * TAU + Math.PI / 6; g[i ? 'lineTo' : 'moveTo'](sx + Math.cos(a) * 30, midY + Math.sin(a) * 30); } g.fill(); g.stroke();
      g.fillStyle = css('--ink'); g.font = '700 11px "Play", sans-serif'; g.fillText('SURICATA', sx, midY + 46);
      g.font = '600 12px "JetBrains Mono", monospace';
      g.fillStyle = css('--hot'); g.fillText(String(fired), sx, midY + 1);

      if (r) {
        const k = Math.min(1, (now - r.start) / r.duration);
        const span = Math.max(0.001, r.packets[r.packets.length - 1]?.t ?? 1);
        const travel = 0.55;
        // Show a sample when there are many: every packet keeps its time slot.
        const step = Math.max(1, Math.floor(r.packets.length / 900));
        const laneOf = (ip: string) => lanes.find((l) => l.ip === ip)?.y ?? midY;
        for (let i = 0; i < r.packets.length; i += step) {
          const p = r.packets[i];
          const at = (p.t / span) * r.duration;
          const u = (now - r.start - at) / travel;
          if (u < 0 || u > 1) continue;
          const host = p.dir === 'out' ? p.dst : p.src;
          const y2 = laneOf(host);
          // out: attacker → sensor → host; in: host → sensor → attacker
          const path = p.dir === 'out' ? [[ax, midY], [sx, midY], [hx, y2]] : [[hx, y2], [sx, midY], [ax, midY]];
          const seg = u < 0.5 ? 0 : 1, v = (u % 0.5) * 2;
          const [x0, y0] = path[seg], [x1, y1] = path[seg + 1];
          const x = x0 + (x1 - x0) * v, y = y0 + (y1 - y0) * v;
          const col = css(VARS[kindOf(p).key]);
          g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 10;
          g.beginPath(); g.arc(x, y, p.dir === 'out' ? 3.2 : 2.4, 0, TAU); g.fill(); g.shadowBlur = 0;
        }
        // alerts flare when their packet reaches the sensor
        for (const a of r.alerts) {
          const at = (a.pkt.t / span) * r.duration + travel / 2;
          if (now - r.start >= at && !flares.some((f) => (f as { id?: Alert }).id === a)) {
            flares.push(Object.assign({ x: sx, y: midY, t0: now, text: `sid ${a.rule.sid}` }, { id: a }));
            fired++;
          }
        }
        // progress line
        g.fillStyle = css('--line'); g.fillRect(20, h - 14, w - 40, 3);
        g.fillStyle = css('--cyan'); g.fillRect(20, h - 14, (w - 40) * k, 3);
      }
      // flare rings and the sid that fired (most recent few)
      flares = flares.filter((f) => now - f.t0 < 1.2);
      flares.slice(-6).forEach((f, i) => {
        const age = now - f.t0;
        g.strokeStyle = css('--hot'); g.lineWidth = 3 * (1 - age / 1.2);
        g.beginPath(); g.arc(f.x, f.y, 30 + age * 60, 0, TAU); g.stroke();
        g.fillStyle = css('--hot'); g.font = '700 12px "JetBrains Mono", monospace';
        g.fillText(f.text, f.x, f.y - 52 - i * 15);
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [t]);
  return <canvas ref={ref} className="wire" aria-hidden="true" />;
}

const LEGEND: [string, string][] = [['syn', 'SYN'], ['synack', 'SYN/ACK'], ['rst', 'RST'], ['xmas', 'FPU'], ['null', 'NULL'], ['udp', 'UDP'], ['icmp', 'ICMP'], ['nse', 'NSE HTTP']];

type Tab = 'wire' | 'rules' | 'eve' | 'fast';

export function Soc({ shell, run, version, onRulesSaved }: { shell: Shell; run: WireRun | null; version: number; onRulesSaved: (text: string, ok: boolean) => void }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>('wire');
  const [draft, setDraft] = useState(shell.rules);
  const [check, setCheck] = useState<{ ok: boolean; text: string } | null>(null);
  // version bumps after every command, so the log views re-read the files.
  const eve = useMemo(() => (shell.files[EVE_PATH] ?? '').trim().split('\n').filter(Boolean), [shell, version]);
  const fast = useMemo(() => (shell.files[FAST_PATH] ?? '').trim(), [shell, version]);
  useEffect(() => { setDraft(shell.rules); }, [shell, version]);
  const parsed = useMemo(() => parseRules(draft), [draft]);
  const save = () => {
    const v = validateOutput(draft);
    setCheck(v);
    if (v.ok) shell.rules = draft;
    onRulesSaved(draft, v.ok);
  };
  const rows = eve.slice(-200).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse();
  return (
    <div className="soc">
      <nav className="soc-tabs" role="tablist">
        {([['wire', t('Wire', 'Καλώδιο')], ['rules', 'local.rules'], ['eve', 'eve.json'], ['fast', 'fast.log']] as [Tab, string][]).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}{k === 'eve' && eve.length > 0 && <i className="soc-count">{eve.length}</i>}
          </button>
        ))}
      </nav>
      <div className="soc-body">
        {tab === 'wire' && (
          <>
            <Wire run={run} />
            <div className="wire-legend">{LEGEND.map(([k, l]) => <span key={k} style={{ ['--c' as string]: `var(${VARS[k]})` }}>{l}</span>)}</div>
            {!run && <p className="soc-empty">{t('Scan a host in 10.10.10.0/24: the sensor shows every packet and flares on each alert.', 'Σαρώστε έναν υπολογιστή του 10.10.10.0/24: ο αισθητήρας δείχνει κάθε πακέτο και αναβοσβήνει σε κάθε ειδοποίηση.')}</p>}
          </>
        )}
        {tab === 'rules' && (
          <div className="rules">
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} aria-label="local.rules" />
            <div className="rules-side">
              <button className="btn hot" onClick={save}>{t('Save & validate (suricata -T)', 'Αποθήκευση & έλεγχος (suricata -T)')}</button>
              <p className="rules-stat">{parsed.rules.length} {t('rules', 'κανόνες')} · {parsed.errors.length} {t('errors', 'σφάλματα')}</p>
              {check && <pre className={`rules-out ${check.ok ? 'ok' : 'bad'}`}>{check.text}</pre>}
              {!check && parsed.errors.slice(0, 4).map((e, i) => <div key={i} className="obj-wrong">{t('line', 'γραμμή')} {e.line}: {e.message}</div>)}
            </div>
          </div>
        )}
        {tab === 'eve' && (
          <div className="loglist">
            {!rows.length && <p className="soc-empty">{t('No alerts yet.', 'Καμία ειδοποίηση ακόμη.')}</p>}
            {rows.map((a, i) => (
              <details key={i} className="eve-row">
                <summary><b>{a.alert?.signature}</b><span>sid {a.alert?.signature_id}</span><span>{a.src_ip}{a.src_port !== undefined ? `:${a.src_port}` : ''} → {a.dest_ip}{a.dest_port !== undefined ? `:${a.dest_port}` : ''}</span><span className={`sev s${a.alert?.severity}`}>sev {a.alert?.severity}</span></summary>
                <pre>{JSON.stringify(a, null, 2)}</pre>
              </details>
            ))}
          </div>
        )}
        {tab === 'fast' && <pre className="loglist fastlog">{fast || t('(empty)', '(κενό)')}</pre>}
      </div>
    </div>
  );
}
