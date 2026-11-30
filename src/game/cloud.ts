// Online profiles: when the game is served by server/server.mjs (e.g. on Render),
// players sign in with a callsign and PIN, saves sync to the server and the
// leaderboard is shared. Without the API (desktop app, plain dev server) the
// game stays offline with its local save.
import type { Save } from './progress';

const TOKEN = 'nmaplab:token';
const CALLSIGN = 'nmaplab:callsign';

export interface Session { token: string; callsign: string }
export interface LeaderRow { callsign: string; xp: number; solved: number; badges: number; updated_at: string }
export interface Scoreboard { firstBloods: { key: string; callsign: string; at: string }[]; recent: { callsign: string; key: string; xp: number; at: string }[] }

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* session only */ } };

let online: Promise<boolean> | null = null;
/** True when the server API answers. */
export function apiAvailable(): Promise<boolean> {
  online ??= fetch('/api/health', { cache: 'no-store' }).then((r) => r.ok && (r.headers.get('content-type') ?? '').includes('json'), () => false);
  return online;
}

export function storedSession(): Session | null {
  const token = get(TOKEN), callsign = get(CALLSIGN);
  return token && callsign ? { token, callsign } : null;
}

export function signOut() { set(TOKEN, null); set(CALLSIGN, null); }

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const r = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
  return body as T;
}

/** Register (new callsign) or sign in. Returns the session and the server's save, if any. */
export async function enter(mode: 'register' | 'login', callsign: string, pin: string): Promise<{ session: Session; save: Save | null }> {
  const r = await call<{ token: string; callsign: string; save: Save | null }>(`/api/${mode}`, { method: 'POST', body: JSON.stringify({ callsign, pin }) });
  set(TOKEN, r.token); set(CALLSIGN, r.callsign);
  return { session: { token: r.token, callsign: r.callsign }, save: r.save };
}

export async function fetchMe(s: Session): Promise<Save | null> {
  return (await call<{ save: Save | null }>('/api/me', { token: s.token })).save;
}

// Saves are pushed a moment after the last change, so a burst of updates is one request.
let timer: ReturnType<typeof setTimeout> | null = null;
export function pushSave(s: Session, save: Save, onError?: (e: Error) => void) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    call('/api/save', { method: 'PUT', token: s.token, body: JSON.stringify({ save }) }).catch((e: Error) => onError?.(e));
  }, 800);
}

export const fetchLeaderboard = () => call<{ players: LeaderRow[] }>('/api/leaderboard').then((r) => r.players);
export const fetchScoreboard = () => call<Scoreboard>('/api/scoreboard');
