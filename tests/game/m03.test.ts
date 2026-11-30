import mission from '../../src/game/missions/m03-lights-in-the-dark';
import { MISSIONS } from '../../src/game/missions';
import { checkFlag, normalise } from '../../src/game/check';
import { runLine } from '../../src/nmap/scan';
import type { Bi, RunCtx } from '../../src/game/types';

/** Answers that are domain vocabulary, taught in briefings: only the output lines that reveal them must stay hidden. */
const GENERIC = /^(open|closed|filtered|unfiltered|open[|]filtered|linux|windows|[0-9]{1,2})$/;
const NL = String.fromCharCode(10);

const run = (cmd: string): RunCtx => ({ line: cmd, scan: runLine(cmd), live: false });
const everything = (r: RunCtx) => [r.scan.text, ...Object.values(r.scan.files)].join(NL).toLowerCase();

/** Every string a student can read by mission `upTo` before solving it: briefings, samples, notes, anatomy, codex, tasks, hints. */
function visibleText(upTo: number): string {
  const out: string[] = [];
  const bi = (b: Bi) => out.push(...b);
  for (const m of MISSIONS.filter((x) => x.n <= upTo)) {
    bi(m.title); bi(m.blurb); bi(m.codename);
    for (const b of m.briefing) {
      bi(b.title); bi(b.body);
      const v = b.visual;
      if (v?.kind === 'output') { out.push(v.text); v.notes.forEach(([, n]) => bi(n)); }
      if (v?.kind === 'anatomy') { out.push(v.cmd); v.parts.forEach(([t, l]) => { out.push(t); bi(l); }); }
    }
    for (const c of m.codex) { out.push(c.term); bi(c.detail); }
    for (const o of m.objectives) { bi(o.title); bi(o.task); bi(o.hint); }
  }
  return out.join(NL).toLowerCase();
}

describe('mission 03: m03-lights-in-the-dark', () => {
  test('ids are unique and text exists in both languages', () => {
    const ids = mission.objectives.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    const bis = [mission.codename, mission.title, mission.blurb, ...mission.briefing.flatMap((b) => [b.title, b.body]),
      ...mission.objectives.flatMap((o) => [o.title, o.task, o.hint, o.solution]), ...mission.codex.map((c) => c.detail)];
    for (const [en, el] of bis) { expect(en.trim()).not.toBe(''); expect(el.trim()).not.toBe(''); }
    expect(mission.objectives.length).toBeGreaterThanOrEqual(5);
    expect(mission.objectives.length).toBeLessThanOrEqual(8);
  });

  test('anatomy parts appear in their command', () => {
    for (const b of mission.briefing) if (b.visual?.kind === 'anatomy') for (const [tok] of b.visual.parts) expect(b.visual.cmd).toContain(tok);
  });

  for (const o of mission.objectives) {
    test(`objective ${o.id}`, () => {
      expect(o.cmd).toBeTruthy();
      expect(o.xp).toBeGreaterThanOrEqual(15);
      expect(o.xp).toBeLessThanOrEqual(60);
      if (o.run) { expect(o.flag).toBeUndefined(); expect(o.run(run(o.cmd!))).toBe(true); return; }
      const f = o.flag!;
      expect(['recall', 'predict', 'lab']).toContain(f.kind);
      expect(f.placeholder ?? '').toMatch(/^NMAP[{]/);
      for (const a of f.answers ?? []) expect(checkFlag(o, a), a).toBe(true);
      const plain = f.answers!.find((a) => !/^(nmap|flag)[{]/i.test(a))!;
      expect(checkFlag(o, 'NMAP{' + plain + '}')).toBe(true);
      expect(checkFlag(o, 'flag{' + plain + '}')).toBe(true);
      expect(checkFlag(o, 'definitely wrong')).toBe(false);
      if (f.kind === 'lab') {
        const key = normalise(plain);
        const out = everything(run(o.cmd!));
        // The lab terminal prints the answer...
        expect(out, 'lab answer printed by cmd').toContain(key);
        // ...and nothing readable by this mission gives it away: distinctive answers never appear, and for
        // vocabulary answers the output lines that reveal this particular answer are not shown in any sample.
        const seen = visibleText(mission.n);
        if (!GENERIC.test(key)) expect(seen, 'lab answer visible before solving').not.toContain(key);
        for (const line of out.split(NL).filter((l) => l.includes(key) && l.trim().length > 8))
          expect(seen, 'evidence line shown in a sample: ' + line).not.toContain(line.trim());
      }
    });
  }
});
