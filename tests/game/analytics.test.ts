import { classStats, exportRecord, importRecord, playerStats, sanitizeSave } from '../../src/game/analytics';
import { sanitizeProfile } from '../../src/game/profile';
import { MISSIONS, key } from '../../src/game/missions';
import { fresh } from '../../src/game/progress';

const m1 = MISSIONS[0];
const all1 = m1.objectives.map((o) => key(m1, o.id));

describe('progress files', () => {
  test('export then import gives the same record', () => {
    const save = { ...fresh(), done: all1, xp: Object.fromEntries(m1.objectives.map((o) => [key(m1, o.id), o.xp])), stats: { scans: 4, live: 0, flags: 5, wrong: 2 } };
    const r = importRecord(exportRecord({ callsign: 'trinity', save, profile: sanitizeProfile({ bio: 'hi' }) }));
    expect(typeof r).toBe('object');
    if (typeof r === 'string') return;
    expect(r.callsign).toBe('trinity');
    expect(r.save.done).toEqual(all1);
    expect(r.profile?.bio).toBe('hi');
  });
  test('tampered files cannot invent objectives or XP', () => {
    const s = sanitizeSave({ done: [...all1, 'made:up'], xp: { [all1[0]]: 10_000, 'made:up': 50 }, stats: { flags: -3 } });
    expect(s.done).toEqual(all1);
    expect(s.xp[all1[0]]).toBe(m1.objectives[0].xp);
    expect(s.stats.flags).toBe(0);
    expect(importRecord('{"format":"other"}')).toBe('not an NmapLab progress file');
    expect(importRecord('nope')).toBe('not a JSON file');
  });
});

describe('class statistics', () => {
  test('per-player and per-mission figures', () => {
    const a = { callsign: 'a', save: sanitizeSave({ done: all1, xp: Object.fromEntries(all1.map((k) => [k, 20])), hinted: [all1[0]], stats: { flags: 3, wrong: 1 } }) };
    const b = { callsign: 'b', save: fresh() };
    const pa = playerStats(a);
    expect(pa.missions[0]).toBe(1);
    expect(pa.accuracy).toBe(0.75);
    expect(pa.helped).toBe(1);
    const cs = classStats([b, a]);
    expect(cs.players.map((p) => p.callsign)).toEqual(['a', 'b']);
    expect(cs.missionAvg[0]).toBe(0.5);
    expect(cs.missionDone[0]).toBe(1);
    expect(cs.objectives.find((o) => o.key === all1[0])).toMatchObject({ solved: 1, helped: 1 });
    expect(cs.totals.players).toBe(2);
  });
});
