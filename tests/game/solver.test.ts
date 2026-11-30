// Plays the whole campaign the way a student does: one terminal session per operation, each
// objective's command typed in order, then the run-check or the flag. Missions unlock in turn and
// the run must end with every objective done and full XP. With SOLVE_REPORT=<file> it also writes
// an instructor report (commands, evidence, answers) there; keep that file out of the repository.
import { writeFileSync } from 'node:fs';
import { MISSIONS, isUnlocked, key, maxXp } from '../../src/game/missions';
import { checkFlag, normalise } from '../../src/game/check';
import { newShell } from '../../src/nmap/shell';
import { runBlue } from '../../src/blue/ctx';
import { CLOCK } from './blue-missions';

test('the whole campaign is solvable in order, to full XP', () => {
  const done: string[] = [];
  let xp = 0;
  const report: string[] = ['# NmapLab solver report', '', `${MISSIONS.length} operations, ${maxXp} XP`, ''];
  for (const m of MISSIONS) {
    expect(isUnlocked(m, done), `${m.id} unlocks after the previous one`).toBe(true);
    report.push(`## ${String(m.n).padStart(2, '0')} ${m.codename[0]} (${m.side ?? 'red'})`, '');
    const sh = newShell(CLOCK);
    for (const o of m.objectives) {
      let last = runBlue(sh, o.cmd!.split('\n')[0]);
      for (const l of o.cmd!.split('\n').slice(1)) last = runBlue(sh, l);
      const text = last.out.text;
      let ok: boolean, how: string;
      if (o.run) {
        ok = o.run(last.ctx);
        how = 'run-check';
      } else {
        const f = o.flag!;
        const answer = f.answers![0];
        const typed = /^nmap{/i.test(answer) ? answer : `NMAP{${answer}}`;
        ok = checkFlag(o, typed);
        if (f.kind === 'lab') {
          // The student must be able to read it in what the terminal printed.
          const seen = text.toLowerCase().includes(normalise(answer).toLowerCase()) || text.toLowerCase().includes(answer.toLowerCase());
          expect(seen, `${m.id}:${o.id} lab answer printed by its command`).toBe(true);
        }
        how = `flag (${f.kind}) ${typed}`;
      }
      expect(ok, `${m.id}:${o.id}`).toBe(true);
      done.push(key(m, o.id));
      xp += o.xp;
      const evidence = text.split('\n').filter((l) => l.trim()).slice(-3).map((l) => `    ${l}`).join('\n');
      report.push(`- [x] ${o.id} (${o.xp} XP) · ${how}`, '  ```', ...o.cmd!.split('\n').map((l) => `  $ ${l}`), '  ```', evidence ? `  last lines:\n${evidence}` : '', '');
    }
  }
  expect(xp).toBe(maxXp);
  report.push(`Total: ${done.length} objectives, ${xp}/${maxXp} XP.`);
  if (process.env.SOLVE_REPORT) writeFileSync(process.env.SOLVE_REPORT, report.join('\n'));
});
