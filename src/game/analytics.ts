// Class statistics for the educator view, and the progress files students export.
// Pure: the same numbers whether they come from the server or from imported files.
import { MISSIONS, key } from './missions';
import { fresh, totalXp, type Save } from './progress';
import { sanitizeProfile, type Profile } from './profile';
import type { Bi } from './types';

export interface PlayerRecord {
  callsign: string;
  save: Save;
  profile?: Profile;
  /** ISO time of the last save. */
  updated?: string;
}

/** Every objective key the game knows, with its base XP. */
const KNOWN = new Map(MISSIONS.flatMap((m) => m.objectives.map((o) => [key(m, o.id), o.xp] as const)));

/** A save from an untrusted source (a file, the network) reduced to known objectives and capped XP. */
export function sanitizeSave(raw: unknown): Save {
  const f = fresh();
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const keys = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter((k): k is string => typeof k === 'string' && KNOWN.has(k)))] : []);
  const done = keys(s.done);
  const xpIn = (s.xp && typeof s.xp === 'object' ? s.xp : {}) as Record<string, unknown>;
  const xp: Record<string, number> = {};
  for (const k of done) xp[k] = Math.max(0, Math.min(KNOWN.get(k)!, Math.round(Number(xpIn[k]) || 0)));
  const st = (s.stats && typeof s.stats === 'object' ? s.stats : {}) as Record<string, unknown>;
  const n = (v: unknown) => Math.max(0, Math.min(1e6, Math.round(Number(v) || 0)));
  return {
    ...f, done, xp,
    hinted: keys(s.hinted), revealed: keys(s.revealed),
    badges: Array.isArray(s.badges) ? [...new Set(s.badges.filter((b): b is string => typeof b === 'string' && b.length < 40))] : [],
    stats: { scans: n(st.scans), live: n(st.live), flags: n(st.flags), wrong: n(st.wrong) },
  };
}

// ---------- progress files ----------
export const FILE_FORMAT = 'nmaplab-progress';

export function exportRecord(r: PlayerRecord): string {
  return JSON.stringify({ format: FILE_FORMAT, version: 1, exported: new Date().toISOString(), callsign: r.callsign, profile: r.profile, save: r.save }, null, 1);
}

/** A progress file back to a record, or an error message. */
export function importRecord(text: string): PlayerRecord | string {
  let j: Record<string, unknown>;
  try { j = JSON.parse(text); } catch { return 'not a JSON file'; }
  if (!j || j.format !== FILE_FORMAT) return 'not an NmapLab progress file';
  const callsign = typeof j.callsign === 'string' ? j.callsign.trim().slice(0, 20) : '';
  if (!callsign) return 'the file has no callsign';
  return { callsign, save: sanitizeSave(j.save), profile: j.profile ? sanitizeProfile(j.profile) : undefined, updated: typeof j.exported === 'string' ? j.exported : undefined };
}

// ---------- statistics ----------
export interface PlayerStats {
  callsign: string;
  xp: number;
  solved: number;
  /** Correct flags / all flag submissions, 0..1 (null with no submissions). */
  accuracy: number | null;
  /** Objectives finished with a hint or the worked solution. */
  helped: number;
  scans: number;
  badges: number;
  /** Per mission: share of its objectives done, 0..1 (MISSIONS order). */
  missions: number[];
  updated?: string;
}

export const missionAxes: { id: string; label: Bi }[] = MISSIONS.map((m) => ({ id: m.id, label: m.codename }));

export function playerStats(r: PlayerRecord): PlayerStats {
  const s = r.save;
  const tries = s.stats.flags + s.stats.wrong;
  return {
    callsign: r.callsign,
    xp: totalXp(s),
    solved: s.done.length,
    accuracy: tries ? s.stats.flags / tries : null,
    helped: new Set([...s.hinted, ...s.revealed].filter((k) => s.done.includes(k))).size,
    scans: s.stats.scans,
    badges: s.badges.length,
    missions: MISSIONS.map((m) => m.objectives.filter((o) => s.done.includes(key(m, o.id))).length / m.objectives.length),
    updated: r.updated,
  };
}

export interface ObjectiveStat { key: string; mission: number; title: Bi; solved: number; helped: number }

export interface ClassStats {
  players: PlayerStats[];
  /** Mean of players' mission completion, per mission. */
  missionAvg: number[];
  /** Players who finished each mission. */
  missionDone: number[];
  objectives: ObjectiveStat[];
  totals: { players: number; xp: number; avgXp: number; solves: number; accuracy: number | null; maxXp: number };
}

export function classStats(records: PlayerRecord[]): ClassStats {
  const players = records.map(playerStats).sort((a, b) => b.xp - a.xp || b.solved - a.solved);
  const n = players.length || 1;
  const missionAvg = MISSIONS.map((_, i) => players.reduce((a, p) => a + p.missions[i], 0) / n);
  const missionDone = MISSIONS.map((_, i) => players.filter((p) => p.missions[i] === 1).length);
  const objectives: ObjectiveStat[] = MISSIONS.flatMap((m) => m.objectives.map((o) => {
    const k = key(m, o.id);
    return {
      key: k, mission: m.n, title: o.title,
      solved: records.filter((r) => r.save.done.includes(k)).length,
      helped: records.filter((r) => r.save.done.includes(k) && (r.save.hinted.includes(k) || r.save.revealed.includes(k))).length,
    };
  }));
  const flags = records.reduce((a, r) => a + r.save.stats.flags, 0), wrong = records.reduce((a, r) => a + r.save.stats.wrong, 0);
  const xp = players.reduce((a, p) => a + p.xp, 0);
  return {
    players, missionAvg, missionDone, objectives,
    totals: {
      players: players.length, xp, avgXp: players.length ? Math.round(xp / players.length) : 0,
      solves: players.reduce((a, p) => a + p.solved, 0),
      accuracy: flags + wrong ? flags / (flags + wrong) : null,
      maxXp: [...KNOWN.values()].reduce((a, b) => a + b, 0),
    },
  };
}
