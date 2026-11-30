import mission from '../../src/game/missions/m09-blue-shift';
import { checkMission, playCmd } from './blue-missions';

describe('mission 09: blue shift', () => {
  checkMission(mission);
  test('a SYN rule without detection_filter does not count, and a starter shell raises no SYN alerts', () => {
    const o = mission.objectives.find((x) => x.id === 'syn-rule')!;
    const { ctx } = playCmd(`echo 'alert tcp any any -> $HOME_NET any (msg:"syn"; flags:S; sid:1000001;)' >> local.rules\nsudo nmap -sS 10.10.10.66`);
    expect(ctx.blue!.alerts.length).toBeGreaterThan(0);
    expect(o.run!(ctx)).toBe(false);
    expect(o.run!(playCmd('sudo nmap -sS 10.10.10.66').ctx)).toBe(false);
  });
  test('scanning scanme raises nothing: the sensor watches the range only', () => {
    const { ctx } = playCmd('sudo cp reference.rules local.rules\nsudo nmap -sS -sX scanme.nmap.org');
    expect(ctx.blue!.alerts).toEqual([]);
  });
});
