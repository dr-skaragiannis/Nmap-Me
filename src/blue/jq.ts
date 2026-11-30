// A small jq for eve.json: one JSON object per line in, one result per line out.
// Supports -r, -c, `.a.b`, `.`, `select(<path> ==|!= <literal>)`, pipes between
// them, and `keys`. Enough for SOC-style one-liners.

type Json = unknown;

function path(expr: string): ((v: Json) => Json) | null {
  const e = expr.trim();
  if (e === '.') return (v) => v;
  if (!/^(\.[A-Za-z_][\w-]*)+$/.test(e)) return null;
  const keys = e.slice(1).split('.');
  return (v) => keys.reduce<Json>((o, k) => (o && typeof o === 'object' ? (o as Record<string, Json>)[k] : null) ?? null, v);
}

function literal(s: string): Json | undefined {
  const t = s.trim();
  if (/^".*"$/.test(t)) return t.slice(1, -1);
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  if (t === 'true' || t === 'false') return t === 'true';
  if (t === 'null') return null;
  return undefined;
}

type Stage = (v: Json) => Json[];

function stage(expr: string): Stage | string {
  const e = expr.trim();
  const sel = /^select\((.+?)\s*(==|!=)\s*(.+)\)$/.exec(e);
  if (sel) {
    const p = path(sel[1]), lit = literal(sel[3]);
    if (!p || lit === undefined) return `jq: error: syntax error in ${e}`;
    return (v) => ((p(v) === lit) === (sel[2] === '==') ? [v] : []);
  }
  if (e === 'keys') return (v) => (v && typeof v === 'object' ? [Object.keys(v as object).sort()] : []);
  const p = path(e);
  if (!p) return `jq: error: ${e}/0 is not defined at <top-level>, line 1:`;
  return (v) => [p(v)];
}

/** Run jq over JSON lines. args: flags and the filter (the file is already read). */
export function jq(args: string[], input: string): string {
  const raw = args.includes('-r');
  const compact = args.includes('-c');
  const filter = args.find((a) => !a.startsWith('-')) ?? '.';
  const stages: Stage[] = [];
  for (const part of splitPipes(filter)) {
    const s = stage(part);
    if (typeof s === 'string') return s;
    stages.push(s);
  }
  const out: string[] = [];
  for (const line of input.split('\n')) {
    if (!line.trim()) continue;
    let vals: Json[];
    try { vals = [JSON.parse(line)]; } catch { return 'jq: error (at <stdin>:0): Cannot parse input as JSON'; }
    for (const s of stages) vals = vals.flatMap(s);
    for (const v of vals) out.push(raw && typeof v === 'string' ? v : JSON.stringify(v, null, compact || typeof v !== 'object' || v === null ? undefined : 2));
  }
  return out.join('\n');
}

function splitPipes(s: string): string[] {
  const out: string[] = [];
  let cur = '', q = false, depth = 0;
  for (const c of s) {
    if (c === '"') q = !q;
    if (!q && c === '(') depth++;
    if (!q && c === ')') depth--;
    if (c === '|' && !q && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}
