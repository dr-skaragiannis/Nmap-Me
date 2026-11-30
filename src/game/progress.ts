// The save game: completed objectives, XP, badges, settings. Kept in
// localStorage; every access is guarded so blocked storage never stops the game.
import type { Bi } from './types';

const KEY = 'nmaplab:save';

export interface Save {
  /** "missionId:objectiveId" */
  done: string[];
  /** XP earned per done objective (hints reduce it). */
  xp: Record<string, number>;
  /** Objectives where the student opened the hint or the solution. */
  hinted: string[];
  revealed: string[];
  badges: string[];
  /** Missions whose briefing has been read once (it opens automatically the first time). */
  briefed: string[];
  stats: { scans: number; live: number; flags: number; wrong: number };
  settings: { sound: boolean; shake: boolean; effects: boolean; live: boolean };
}

export const fresh = (): Save => ({
  done: [], xp: {}, hinted: [], revealed: [], badges: [], briefed: [],
  stats: { scans: 0, live: 0, flags: 0, wrong: 0 },
  settings: { sound: true, shake: true, effects: true, live: false },
});

export function load(storage: Storage | undefined = globalThis.localStorage): Save {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return fresh();
    const s = JSON.parse(raw);
    const f = fresh();
    return { ...f, ...s, stats: { ...f.stats, ...s.stats }, settings: { ...f.settings, ...s.settings } };
  } catch {
    return fresh();
  }
}

export function persist(s: Save, storage: Storage | undefined = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(s)); } catch { /* session only */ }
}

export const totalXp = (s: Save) => Object.values(s.xp).reduce((a, b) => a + b, 0);

/** XP for an objective after help: the hint costs 25 %, the worked solution 60 %. */
export function award(base: number, hinted: boolean, revealed: boolean): number {
  return Math.round(base * (revealed ? 0.4 : hinted ? 0.75 : 1));
}

export interface Rank { min: number; name: Bi; blurb: Bi }

export const RANKS: Rank[] = [
  { min: 0, name: ['Packet Rookie', 'Αρχάριος πακέτων'], blurb: ['Every operator starts with one scan.', 'Κάθε χειριστής ξεκινά με μία σάρωση.'] },
  { min: 120, name: ['Port Knocker', 'Χτυπητής θυρών'], blurb: ['You can tell open from closed.', 'Ξεχωρίζετε το ανοιχτό από το κλειστό.'] },
  { min: 350, name: ['Host Hunter', 'Κυνηγός υπολογιστών'], blurb: ['Nothing hides from your discovery probes.', 'Τίποτα δεν κρύβεται από τους ανιχνευτές σας.'] },
  { min: 650, name: ['Banner Reader', 'Αναγνώστης banner'], blurb: ['Services tell you their names and versions.', 'Οι υπηρεσίες σάς λένε όνομα και έκδοση.'] },
  { min: 1000, name: ['Recon Operator', 'Χειριστής αναγνώρισης'], blurb: ['Fingerprints, scripts, the full picture.', 'Αποτυπώματα, σενάρια, ολόκληρη η εικόνα.'] },
  { min: 1400, name: ['Network Cartographer', 'Χαρτογράφος δικτύων'], blurb: ['You map networks others only guess at.', 'Χαρτογραφείτε δίκτυα που άλλοι μόνο μαντεύουν.'] },
  { min: 1800, name: ['Ghost in the Wire', 'Φάντασμα στο καλώδιο'], blurb: ['Quiet, thorough, and always in scope.', 'Αθόρυβος, μεθοδικός και πάντα εντός εύρους.'] },
];

export function rankOf(xp: number): { rank: Rank; index: number; next?: Rank } {
  let index = 0;
  RANKS.forEach((r, i) => { if (xp >= r.min) index = i; });
  return { rank: RANKS[index], index, next: RANKS[index + 1] };
}
