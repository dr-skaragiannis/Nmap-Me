// Small SVG charts for the educator view. Colours come from --viz-* tokens (validated per theme
// in styles/game.css); text always uses the ink tokens. Every mark has a hover tooltip.
import { useState, type ReactNode } from 'react';

interface Tip { x: number; y: number; body: ReactNode }

function useTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const on = (body: ReactNode) => (e: React.MouseEvent | React.FocusEvent) => {
    const box = (e.currentTarget as Element).closest('.viz')!.getBoundingClientRect();
    const r = (e.currentTarget as Element).getBoundingClientRect();
    setTip({ x: r.left + r.width / 2 - box.left, y: r.top - box.top, body });
  };
  const off = () => setTip(null);
  const view = tip && <div className="viz-tip" style={{ left: tip.x, top: tip.y }}>{tip.body}</div>;
  return { on, off, view };
}

export interface RadarSeries { name: string; values: number[]; slot: 1 | 2 | 3 }

/** Spider chart, values 0..1 on every axis. */
export function SpiderChart({ axes, series, size = 340 }: { axes: string[]; series: RadarSeries[]; size?: number }) {
  const { on, off, view } = useTip();
  const c = size / 2, R = c - 62, n = axes.length;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v] as const;
  };
  return (
    <div className="viz">
      <svg viewBox={`0 0 ${size} ${size}`} className="viz-svg" role="img" aria-label="spider chart">
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <polygon key={k} points={axes.map((_, i) => pt(i, k).join(',')).join(' ')} className="viz-grid" />
        ))}
        {axes.map((a, i) => {
          const [x, y] = pt(i, 1), [lx, ly] = pt(i, 1.16);
          return (
            <g key={a}>
              <line x1={c} y1={c} x2={x} y2={y} className="viz-grid" />
              <text x={lx} y={ly} className="viz-axis" textAnchor={Math.abs(lx - c) < 8 ? 'middle' : lx > c ? 'start' : 'end'} dominantBaseline="middle">{a}</text>
            </g>
          );
        })}
        <text x={c + 3} y={c - R * 0.5} className="viz-axis faint">50%</text>
        {series.map((s) => (
          <g key={s.name}>
            <polygon points={s.values.map((v, i) => pt(i, v).join(',')).join(' ')} className={`viz-area s${s.slot}`} />
            {s.values.map((v, i) => {
              const [x, y] = pt(i, v);
              return (
                <g key={i} tabIndex={0} onMouseEnter={on(<><b>{s.name}</b><span>{axes[i]}: {Math.round(v * 100)}%</span></>)} onMouseLeave={off} onFocus={on(<><b>{s.name}</b><span>{axes[i]}: {Math.round(v * 100)}%</span></>)} onBlur={off}>
                  <circle cx={x} cy={y} r="12" fill="transparent" />
                  <circle cx={x} cy={y} r="4" className={`viz-dot s${s.slot}`} />
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      {series.length > 1 && <Legend items={series.map((s) => [s.name, s.slot])} />}
      {view}
    </div>
  );
}

export function Legend({ items }: { items: [string, 1 | 2 | 3][] }) {
  return <div className="viz-legend">{items.map(([name, slot]) => <span key={name}><i className={`s${slot}`} />{name}</span>)}</div>;
}

/** Vertical bars from a zero baseline, one series. `fmt` labels values. */
export function BarChart({ data, max, fmt = String, height = 220 }: { data: { label: string; value: number; note?: string }[]; max?: number; fmt?: (v: number) => string; height?: number }) {
  const { on, off, view } = useTip();
  const W = 560, H = height, padL = 34, padB = 44, padT = 18;
  const top = Math.max(max ?? 0, ...data.map((d) => d.value), 1);
  const bw = (W - padL - 8) / data.length;
  const y = (v: number) => H - padB - ((H - padB - padT) * v) / top;
  // Counts get whole-number ticks.
  const ticks = [...new Set([0, 0.5, 1].map((k) => (Number.isInteger(top) ? Math.round(k * top) : k * top)))];
  return (
    <div className="viz">
      <svg viewBox={`0 0 ${W} ${H}`} className="viz-svg" role="img" aria-label="bar chart">
        {ticks.map((t) => (
          <g key={t}><line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="viz-grid" /><text x={padL - 6} y={y(t)} className="viz-axis" textAnchor="end" dominantBaseline="middle">{fmt(t)}</text></g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * bw + 3, w = Math.max(4, bw - 6), yy = y(d.value), hh = H - padB - yy;
          const tip = <><b>{d.label}</b><span>{fmt(d.value)}{d.note ? ` · ${d.note}` : ''}</span></>;
          return (
            <g key={d.label} tabIndex={0} onMouseEnter={on(tip)} onMouseLeave={off} onFocus={on(tip)} onBlur={off}>
              <rect x={x - 2} y={padT} width={w + 4} height={H - padB - padT} fill="transparent" />
              {hh > 0 && <path d={`M${x},${H - padB} V${yy + Math.min(4, hh)} q0,-4 4,-4 h${w - 8} q4,0 4,4 V${H - padB} Z`} className="viz-bar s1" />}
              <text x={x + w / 2} y={yy - 5} className="viz-val" textAnchor="middle">{fmt(d.value)}</text>
              <text x={x + w / 2} y={H - padB + 14} className="viz-axis" textAnchor="middle">{d.label}</text>
            </g>
          );
        })}
        <line x1={padL} x2={W} y1={H - padB} y2={H - padB} className="viz-base" />
      </svg>
      {view}
    </div>
  );
}

export interface ScatterPoint { id: string; x: number; y: number; label: string; hi?: boolean }

/** Scatter of players: x and y on their own linear scales from zero. */
export function ScatterChart({ points, xLabel, yLabel, xMax, yMax, yFmt = String }: { points: ScatterPoint[]; xLabel: string; yLabel: string; xMax: number; yMax: number; yFmt?: (v: number) => string }) {
  const { on, off, view } = useTip();
  const W = 560, H = 280, padL = 44, padB = 38, padT = 14, padR = 14;
  const sx = (v: number) => padL + ((W - padL - padR) * v) / (xMax || 1);
  const sy = (v: number) => H - padB - ((H - padB - padT) * v) / (yMax || 1);
  return (
    <div className="viz">
      <svg viewBox={`0 0 ${W} ${H}`} className="viz-svg" role="img" aria-label="scatter plot">
        {[0, 0.25, 0.5, 0.75, 1].map((k) => (
          <g key={k}>
            <line x1={padL} x2={W - padR} y1={sy(k * yMax)} y2={sy(k * yMax)} className="viz-grid" />
            <text x={padL - 6} y={sy(k * yMax)} className="viz-axis" textAnchor="end" dominantBaseline="middle">{yFmt(k * yMax)}</text>
            <text x={sx(k * xMax)} y={H - padB + 14} className="viz-axis" textAnchor="middle">{Math.round(k * xMax)}</text>
          </g>
        ))}
        <text x={(W + padL) / 2} y={H - 4} className="viz-axis" textAnchor="middle">{xLabel}</text>
        <text x={12} y={(H - padB) / 2} className="viz-axis" textAnchor="middle" transform={`rotate(-90 12 ${(H - padB) / 2})`}>{yLabel}</text>
        {points.map((p) => {
          const tip = <><b>{p.label}</b><span>{xLabel}: {Math.round(p.x)} · {yLabel}: {yFmt(p.y)}</span></>;
          return (
            <g key={p.id} tabIndex={0} onMouseEnter={on(tip)} onMouseLeave={off} onFocus={on(tip)} onBlur={off}>
              <circle cx={sx(p.x)} cy={sy(p.y)} r="12" fill="transparent" />
              <circle cx={sx(p.x)} cy={sy(p.y)} r={p.hi ? 7 : 5} className={`viz-pt ${p.hi ? 's2' : 's1'}`} />
              {p.hi && <text x={sx(p.x) + (sx(p.x) > W * 0.8 ? -10 : 10)} y={sy(p.y) - 8} className="viz-val" textAnchor={sx(p.x) > W * 0.8 ? 'end' : 'start'}>{p.label}</text>}
            </g>
          );
        })}
      </svg>
      {view}
    </div>
  );
}

/** One cell per objective, shaded by share of players who solved it (one hue, light to dark). */
export function HeatStrip({ rows }: { rows: { group: string; cells: { label: string; value: number; note: string }[] }[] }) {
  const { on, off, view } = useTip();
  return (
    <div className="viz heat">
      {rows.map((r) => (
        <div key={r.group} className="heat-row">
          <span className="heat-g">{r.group}</span>
          <div className="heat-cells">
            {r.cells.map((c) => {
              const tip = <><b>{c.label}</b><span>{Math.round(c.value * 100)}% · {c.note}</span></>;
              return <span key={c.label} tabIndex={0} className="heat-c" style={{ '--v': c.value } as React.CSSProperties} onMouseEnter={on(tip)} onMouseLeave={off} onFocus={on(tip)} onBlur={off} />;
            })}
          </div>
        </div>
      ))}
      <div className="heat-scale"><span>0%</span><i /><span>100%</span></div>
      {view}
    </div>
  );
}
