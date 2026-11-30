// The radar: every probe is a photon flying from the operator to the target;
// replies come back coloured by what they mean (SYN/ACK, RST, nothing at all).
import { useEffect, useRef } from 'react';
import type { PortState, ScanResult } from '../nmap/scan';
import { RANGE } from '../nmap/hosts';

const KNOWN = RANGE.map((h) => h.ip);

export interface RadarRun { result: ScanResult; start: number; duration: number }

// Colours come from the active theme's CSS variables (read again when the theme changes).
const C = { grid: '', ring: '', ink: '', dim: '', open: '', closed: '', filtered: '', op: '', unf: '', deck: '', light: false };
function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  Object.assign(C, {
    grid: v('--r-grid'), ring: v('--r-ring'), ink: v('--ink'), dim: v('--dim'), open: v('--cyan'), closed: v('--rose'),
    filtered: v('--amber'), op: v('--hot'), unf: v('--unf'), deck: v('--deck'), light: document.documentElement.dataset.theme === 'framework',
  });
}
/** "#5ef2ff" + alpha → rgba() */
const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
const stateCol = (s: PortState | string) => (s === 'open' ? C.open : s === 'closed' ? C.closed : s === 'unfiltered' ? C.unf : C.filtered);

const TAU = Math.PI * 2;
const hash = (n: number) => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };

interface Photon { x0: number; y0: number; x1: number; y1: number; t0: number; dur: number; col: string; back?: Photon; die?: boolean }

export function Radar({ run, target, onLit, label }: {
  run: RadarRun | null;
  target: string;
  /** An open port or live host lit up, in page coordinates. */
  onLit?: (x: number, y: number, first: boolean) => void;
  label: { up: string; ports: string; firewall: string; operator: string };
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ run, target, onLit, label });
  live.current = { run, target, onLit, label };

  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d')!;
    let w = 0, h = 0, dpr = 1, raf = 0;
    const ro = new ResizeObserver(() => {
      const r = cv.getBoundingClientRect();
      dpr = Math.min(2, devicePixelRatio || 1);
      w = r.width; h = r.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    });
    ro.observe(cv);

    let photons: Photon[] = [];
    let seenRun: RadarRun | null = null;
    let lit = new Set<string>();
    let spawnAcc = 0;
    let lastMs = performance.now();
    readTheme();
    const mo = new MutationObserver(readTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const frame = (ms: number) => {
      const dt = Math.min(0.05, (ms - lastMs) / 1000); lastMs = ms;
      const now = ms / 1000;
      const { run, target, onLit, label } = live.current;
      if (run !== seenRun) { seenRun = run; photons = []; lit = new Set(); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);

      // floor grid
      g.strokeStyle = C.grid; g.lineWidth = 1;
      for (let x = (now * 6) % 32; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }

      const cx = w * 0.6, cy = h * 0.5, R = Math.min(w * 0.36, h * 0.44);
      const op = { x: Math.max(48, w * 0.09), y: h * 0.82 };
      const res = run?.result;
      const k = run ? Math.min(1, (now - run.start) / run.duration) : 1;
      const scanning = !!run && k < 1;
      const multi = !!res && res.addresses > 1;

      // rings + sweep
      g.strokeStyle = C.ring;
      for (const f of [0.28, 0.5, 0.72, 0.94]) { g.beginPath(); g.arc(cx, cy, R * f, 0, TAU); g.stroke(); }
      const sw = (now * (scanning ? 2.6 : 0.7)) % TAU;
      const grad = g.createConicGradient ? g.createConicGradient(sw - 0.9, cx, cy) : null;
      if (grad) {
        grad.addColorStop(0, alpha(C.open, 0)); grad.addColorStop(0.14, alpha(C.open, scanning ? 0.16 : 0.06)); grad.addColorStop(0.145, alpha(C.open, 0));
        g.fillStyle = grad; g.beginPath(); g.arc(cx, cy, R * 0.97, 0, TAU); g.fill();
      }

      // firewall ring when anything was filtered
      const host = res?.hosts.find((x) => x.up);
      const filtered = !!host && [...host.hidden.map((x) => x.state), ...host.ports.map((p) => p.state)].some((s) => s === 'filtered' || s === 'open|filtered');
      if (!multi && filtered && k > 0.15) {
        g.save(); g.setLineDash([10, 7]); g.lineDashOffset = -now * 20; g.strokeStyle = C.filtered; g.lineWidth = 2.5;
        g.beginPath();
        for (let i = 0; i <= 6; i++) { const a = (i / 6) * TAU + Math.PI / 6; const rr = R * 0.36; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
        g.stroke(); g.restore();
        g.fillStyle = C.filtered; g.font = '600 11px "JetBrains Mono", monospace'; g.fillText(label.firewall, cx - R * 0.36, cy - R * 0.36 - 6);
      }

      // node positions
      const portPos = (port: number, proto: string) => {
        const f = port < 1024 ? 0.5 : port < 10000 ? 0.72 : 0.94;
        const a = hash(port * 7 + (proto === 'udp' ? 3 : 0)) * TAU;
        return { x: cx + Math.cos(a) * R * f, y: cy + Math.sin(a) * R * f };
      };
      // Known range hosts get evenly spaced slots; empty addresses are dust on the outer ring.
      const hostPos = (ip: string) => {
        const k = KNOWN.indexOf(ip);
        if (k >= 0) { const a = (k / KNOWN.length) * TAU - Math.PI / 2 + 0.25; return { x: cx + Math.cos(a) * R * 0.72, y: cy + Math.sin(a) * R * 0.72 }; }
        const a = ((+ip.split('.').pop()! || 0) / 256) * TAU - Math.PI / 2;
        return { x: cx + Math.cos(a) * R * 0.95, y: cy + Math.sin(a) * R * 0.95 };
      };
      const toPage = (p: { x: number; y: number }) => { const b = cv.getBoundingClientRect(); return { x: b.left + scrollX + p.x, y: b.top + scrollY + p.y }; };

      // spawn background probes while scanning
      if (scanning && res?.ok) {
        spawnAcc += dt * (multi ? 40 : 55);
        while (spawnAcc > 1) {
          spawnAcc -= 1;
          let to: { x: number; y: number }, col: string, die = false;
          if (multi) {
            to = hostPos(`x.${Math.floor(Math.random() * 256)}`);
            col = C.dim; die = true;
          } else {
            const a = Math.random() * TAU, rr = R * (0.45 + Math.random() * 0.5);
            to = { x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr };
            const dom = host?.hidden[0]?.state ?? 'closed';
            col = stateCol(dom);
            if (dom === 'filtered' || dom === 'open|filtered') { die = true; to = { x: cx + Math.cos(a) * R * 0.36, y: cy + Math.sin(a) * R * 0.36 }; }
          }
          const p: Photon = { x0: op.x, y0: op.y, x1: to.x, y1: to.y, t0: now, dur: 0.35 + Math.random() * 0.2, col: C.op, die };
          if (!die) p.back = { x0: to.x, y0: to.y, x1: op.x, y1: op.y, t0: 0, dur: 0.3, col };
          photons.push(p);
        }
      }

      // events: hosts (multi) or ports (single)
      if (res?.ok) {
        for (const ev of res.events) {
          if (ev.at > k) continue;
          const id = `${ev.kind}:${ev.ip}:${ev.port ?? ''}/${ev.proto ?? ''}`;
          if (lit.has(id)) continue;
          lit.add(id);
          if (ev.kind === 'port' && !multi && ev.port !== undefined) {
            const to = portPos(ev.port, ev.proto ?? 'tcp');
            photons.push({ x0: op.x, y0: op.y, x1: to.x, y1: to.y, t0: now, dur: 0.3, col: C.op, back: ev.state === 'filtered' ? undefined : { x0: to.x, y0: to.y, x1: op.x, y1: op.y, t0: 0, dur: 0.3, col: stateCol(ev.state ?? 'closed') } });
            if (ev.state === 'open' && run && now - run.start < run.duration + 0.2) {
              const first = ![...lit].some((x) => x !== id && x.startsWith('open'));
              lit.add(`open:${id}`);
              onLit?.(toPage(to).x, toPage(to).y, first);
            }
          }
          if (ev.kind === 'host' && multi && ev.up && run && now - run.start < run.duration + 0.2) onLit?.(toPage(hostPos(ev.ip)).x, toPage(hostPos(ev.ip)).y, false);
        }
      }

      // photons
      g.save(); g.globalCompositeOperation = C.light ? 'source-over' : 'lighter';
      const keep: Photon[] = [];
      for (const p of photons) {
        const u = (now - p.t0) / p.dur;
        if (u >= 1) {
          if (p.back) { p.back.t0 = now; keep.push(p.back); }
          continue;
        }
        keep.push(p);
        const x = p.x0 + (p.x1 - p.x0) * u, y = p.y0 + (p.y1 - p.y0) * u;
        const tx = p.x0 + (p.x1 - p.x0) * Math.max(0, u - 0.18), ty = p.y0 + (p.y1 - p.y0) * Math.max(0, u - 0.18);
        g.strokeStyle = p.col; g.globalAlpha = 0.5; g.lineWidth = 2;
        g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke();
        g.globalAlpha = 1; g.fillStyle = p.col; g.shadowColor = p.col; g.shadowBlur = 12;
        g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill(); g.shadowBlur = 0;
      }
      photons = keep.slice(-400);
      g.restore();

      // hidden mass: a dotted outer band of the summarised ports
      if (!multi && host && host.hidden.length) {
        const total = host.hidden.reduce((n, x) => n + x.count, 0);
        const dots = Math.min(240, total);
        let i = 0;
        for (const grp of host.hidden) {
          const n = Math.round((grp.count / total) * dots);
          g.fillStyle = stateCol(grp.state);
          for (let j = 0; j < n; j++, i++) {
            if (i / dots > k) break;
            const a = (i / dots) * TAU;
            g.globalAlpha = 0.35;
            g.fillRect(cx + Math.cos(a) * R * 1.02 - 1, cy + Math.sin(a) * R * 1.02 - 1, 2, 2);
          }
        }
        g.globalAlpha = 1;
      }

      // nodes
      g.font = '600 12px "JetBrains Mono", monospace';
      if (multi && res) {
        for (const hr of res.hosts) {
          const p = hostPos(hr.ip);
          const shown = lit.has(`host:${hr.ip}:/`);
          const known = !!hr.model;
          g.fillStyle = shown && hr.up ? C.open : alpha(C.dim, known && shown ? 0.5 : 0.25);
          g.beginPath(); g.arc(p.x, p.y, shown && hr.up ? 7 : 2, 0, TAU); g.fill();
          if (shown && hr.up) {
            g.fillStyle = C.ink; g.textAlign = p.x < cx ? 'right' : 'left';
            g.fillText(hr.label.replace(/ \(.*/, ''), p.x + (p.x < cx ? -12 : 12), p.y + 4);
          }
        }
        g.textAlign = 'center'; g.fillStyle = C.dim;
        g.fillText(`${res.upCount} ${label.up} / ${res.addresses}`, cx, cy + 4);
      } else {
        if (host) {
          for (const pr of [...host.ports, ...host.open.filter((o) => !host.ports.includes(o))].slice(0, 60)) {
            if (!lit.has(`port:${host.ip}:${pr.port}/${pr.proto}`)) continue;
            const p = portPos(pr.port, pr.proto);
            const col = stateCol(pr.state);
            g.strokeStyle = col; g.globalAlpha = 0.3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(p.x, p.y); g.stroke(); g.globalAlpha = 1;
            g.fillStyle = col; g.shadowColor = col; g.shadowBlur = pr.state === 'open' ? 18 : 0;
            g.beginPath(); g.arc(p.x, p.y, pr.state === 'open' ? 8 : 5, 0, TAU); g.fill(); g.shadowBlur = 0;
            g.fillStyle = C.ink; g.textAlign = p.x < cx ? 'right' : 'left';
            g.fillText(`${pr.port}/${pr.proto} ${pr.service}`, p.x + (p.x < cx ? -14 : 14), p.y + 4);
          }
        }
        // target core
        g.fillStyle = C.deck; g.strokeStyle = host ? C.open : C.dim; g.lineWidth = 2;
        g.beginPath();
        for (let i = 0; i <= 6; i++) { const a = (i / 6) * TAU; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * 26, cy + Math.sin(a) * 26); }
        g.fill(); g.stroke();
        g.fillStyle = C.ink; g.textAlign = 'center'; g.font = '700 13px "Play", sans-serif';
        const name = host?.label ?? target;
        g.fillText(name.replace(/ \(.*/, ''), cx, cy + 46);
        g.font = '500 11px "JetBrains Mono", monospace'; g.fillStyle = C.dim;
        if (host) {
          const shown = host.open.filter((o) => lit.has(`port:${host.ip}:${o.port}/${o.proto}`)).length;
          g.fillText(`${shown} ${label.ports}`, cx, cy + 4);
        }
      }

      // operator
      g.fillStyle = C.op; g.shadowColor = C.op; g.shadowBlur = 14;
      g.beginPath(); g.arc(op.x, op.y, 9, 0, TAU); g.fill(); g.shadowBlur = 0;
      g.fillStyle = C.ink; g.textAlign = 'left'; g.font = '600 11px "JetBrains Mono", monospace';
      g.fillText(label.operator, op.x + 16, op.y + 4);

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); };
  }, []);

  return <canvas ref={ref} className="radar" aria-hidden="true" />;
}
