import mission from '../../src/game/missions/m10-containment';
import { checkMission, playCmd } from './blue-missions';
import { incident } from '../../src/blue/incident';

describe('mission 10: containment', () => {
  checkMission(mission);
  test('the incident tells the story: sweep, full scan of the vault, ghost port, NSE', () => {
    const sids = new Set(incident().alerts.map((a) => a.rule.sid));
    for (const s of [1000001, 1000005, 1000007, 1000008]) expect(sids).toContain(s);
    expect(new Set(incident().alerts.map((a) => a.pkt.src))).toEqual(new Set(['10.10.99.5']));
  });
  test('verify fails without the block', () => {
    const o = mission.objectives.find((x) => x.id === 'verify')!;
    expect(o.run!(playCmd('sudo nmap -Pn -p 22,443 10.10.10.66').ctx)).toBe(false);
  });
});
