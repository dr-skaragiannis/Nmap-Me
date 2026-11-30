import type { Mission } from '../types';
import m01 from './m01-first-contact';
import m02 from './m02-knock-knock';
import m03 from './m03-lights-in-the-dark';
import m04 from './m04-silent-running';
import m05 from './m05-banner-grab';
import m06 from './m06-fingerprint';
import m07 from './m07-script-engine';
import m08 from './m08-ghost-protocol';
import m09 from './m09-blue-shift';
import m10 from './m10-containment';
import m11 from './m11-smoke-and-mirrors';

export const MISSIONS: Mission[] = [m01, m02, m03, m04, m05, m06, m07, m08, m09, m10, m11];

export const missionById = (id: string | undefined) => MISSIONS.find((m) => m.id === id);

export const key = (m: Mission, objectiveId: string) => `${m.id}:${objectiveId}`;

export const isComplete = (m: Mission, done: string[]) => m.objectives.every((o) => done.includes(key(m, o.id)));

/** A mission opens once the one before it is complete. */
export const isUnlocked = (m: Mission, done: string[]) => m.n === 1 || isComplete(MISSIONS[m.n - 2], done);

export const maxXp = MISSIONS.reduce((n, m) => n + m.objectives.reduce((a, o) => a + o.xp, 0), 0);
