// Shared checks for the blue missions: run each objective's cmd lines on a fresh shell.
import type { Mission } from '../../src/game/types';
import { newShell } from '../../src/nmap/shell';
import { runBlue } from '../../src/blue/ctx';
import { checkFlag } from '../../src/game/check';

export const CLOCK = () => new Date(2026, 10, 30, 9, 41);

export function playCmd(cmd: string) {
  const sh = newShell(CLOCK);
  let last = runBlue(sh, cmd.split('\n')[0]);
  for (const l of cmd.split('\n').slice(1)) last = runBlue(sh, l);
  return { sh, ...last };
}

export function checkMission(mission: Mission) {
  test('structure: both languages, unique ids, kinds', () => {
    expect(mission.side).toBe('blue');
    expect(mission.briefing.length).toBeGreaterThanOrEqual(4);
    expect(mission.briefing.length).toBeLessThanOrEqual(6);
    expect(mission.objectives.length).toBeGreaterThanOrEqual(6);
    expect(mission.objectives.length).toBeLessThanOrEqual(8);
    for (const b of [...mission.briefing.flatMap((x) => [x.title, x.body]), mission.title, mission.codename, mission.blurb, ...mission.codex.map((c) => c.detail)])
      for (const s of b) expect(s.trim()).not.toBe('');
    for (const o of mission.objectives) for (const b of [o.title, o.task, o.hint, o.solution]) for (const s of b) expect(s.trim()).not.toBe('');
    expect(new Set(mission.objectives.map((o) => o.id)).size).toBe(mission.objectives.length);
    for (const b of mission.briefing) {
      if (b.visual?.kind === 'anatomy') for (const [tok] of b.visual.parts) expect(b.visual.cmd).toContain(tok);
      if (b.visual?.kind === 'output') {
        const n = b.visual.text.split('\n').length;
        expect(b.visual.text.trim()).not.toBe('');
        for (const [line] of b.visual.notes) expect(line).toBeLessThan(n);
      }
    }
  });
  for (const o of mission.objectives) {
    test(`objective ${o.id}`, () => {
      expect(o.cmd).toBeTruthy();
      expect(o.xp).toBeGreaterThanOrEqual(20);
      expect(o.xp).toBeLessThanOrEqual(50);
      const { ctx, out } = playCmd(o.cmd!);
      if (o.run) {
        expect(o.flag).toBeUndefined();
        expect(o.run(ctx)).toBe(true);
      } else {
        const f = o.flag!;
        expect(['recall', 'predict', 'lab']).toContain(f.kind);
        // A lab answer must be printed by its command; recall/predict answers come from the briefing.
        if (f.kind === 'lab') expect(out.text.toLowerCase()).toContain(f.answers![0].toLowerCase());
        expect(checkFlag(o, f.answers![0])).toBe(true);
        expect(checkFlag(o, `NMAP{${f.answers![0]}}`)).toBe(true);
        expect(checkFlag(o, 'definitely-wrong')).toBe(false);
      }
    });
  }
}
