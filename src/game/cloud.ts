// Online profiles: when the game is served by server/server.mjs (e.g. on Render),
// players sign in with a callsign and PIN, saves sync to the server and the
// leaderboard is shared. Without the API (desktop app, plain dev server) the
// game stays offline with its local save.
import type { Save } from './progress';
import type { Profile } from './profile';
import { localApi } from './localServer';

const TOKEN = 'nmaplab:token';
const CALLSIGN = 'nmaplab:callsign';

export interface Session { token: string; callsign: string; role?: 'student' | 'educator' }
export interface LeaderRow { callsign: string; xp: number; solved: number; badges: number; updated_at: string }
export interface Scoreboard { firstBloods: { key: string; callsign: string; at: string }[]; recent: { callsign: string; key: string; xp: number; at: string }[] }

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* session only */ } };

// Where the API lives. Served by server.mjs: the same origin. The static edition (GitHub Pages)
// can point at a class server: Settings → class server, or ?server=https://... in the address.
const SERVER = 'nmaplab:server';
export function serverUrl(): string {
  try {
    const q = new URLSearchParams(location.search).get('server');
    if (q !== null) set(SERVER, q.trim() || null);
  } catch { /* no location */ }
  return (get(SERVER) ?? '').replace(/\/+$/, '');
}
export function setServerUrl(url: string) { set(SERVER, url.trim().replace(/\/+$/, '') || null); online = null; }
const api = (path: string) => serverUrl() + path;

/**
 * The static edition (npm run build:html) with no class server set runs the server's API inside the
 * browser (localServer.ts): accounts, leaderboard, profiles, chat and the educator view on this device.
 */
export const IS_STATIC = import.meta.env.VITE_EDITION === 'static';
export const localMode = () => IS_STATIC && !serverUrl();

let online: Promise<boolean> | null = null;
/** True when the server API answers (always, in local mode). */
export function apiAvailable(): Promise<boolean> {
  if (localMode()) return Promise.resolve(true);
  online ??= fetch(api('/api/health'), { cache: 'no-store' }).then((r) => r.ok && (r.headers.get('content-type') ?? '').includes('json'), () => false);
  return online;
}

export function storedSession(): Session | null {
  const token = get(TOKEN), callsign = get(CALLSIGN);
  return token && callsign ? { token, callsign, role: storedRole() } : null;
}

export function signOut() { set(TOKEN, null); set(CALLSIGN, null); }
const ROLE = 'nmaplab:role';
export const storedRole = () => (get(ROLE) === 'educator' ? 'educator' : 'student');

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  if (localMode()) return (await localApi(path, init.method ?? 'GET', init.body ? JSON.parse(String(init.body)) : undefined, init.token)) as T;
  const r = await fetch(api(path), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
  return body as T;
}

/** Register (new callsign) or sign in. Returns the session and the server's save, if any. */
export async function enter(mode: 'register' | 'login', callsign: string, pin: string): Promise<{ session: Session; save: Save | null }> {
  const r = await call<{ token: string; callsign: string; role?: 'student' | 'educator'; save: Save | null }>(`/api/${mode}`, { method: 'POST', body: JSON.stringify({ callsign, pin }) });
  set(TOKEN, r.token); set(CALLSIGN, r.callsign); set(ROLE, r.role ?? 'student');
  return { session: { token: r.token, callsign: r.callsign, role: r.role }, save: r.save };
}

export async function fetchMe(s: Session): Promise<Save | null> {
  const r = await call<{ save: Save | null; role?: string }>('/api/me', { token: s.token });
  set(ROLE, r.role === 'educator' ? 'educator' : 'student');
  s.role = r.role === 'educator' ? 'educator' : 'student';
  return r.save;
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

// ---------- profiles ----------
export interface PlayerCard { callsign: string; xp: number; solved: number; badges: number; role?: string; profile: Profile | null; updated_at?: string }
export const fetchPlayers = () => call<{ players: PlayerCard[] }>('/api/players').then((r) => r.players);
export const fetchPlayer = (callsign: string) => call<PlayerCard>(`/api/players/${encodeURIComponent(callsign)}`);
export const putProfile = (s: Session, profile: Profile) => call<{ profile: Profile }>('/api/profile', { method: 'PUT', token: s.token, body: JSON.stringify({ profile }) });

// ---------- chat ----------
export interface ChatMsg { id: number; callsign: string; text: string; at: string; role?: string; avatar?: Profile['avatar'] | null }
export const fetchChat = (after = 0) => call<{ messages: ChatMsg[] }>(`/api/chat?after=${after}`).then((r) => r.messages);
export const sendChat = (s: Session, text: string) => call<{ message: ChatMsg }>('/api/chat', { method: 'POST', token: s.token, body: JSON.stringify({ text }) }).then((r) => r.message);
export const deleteChat = (s: Session, id: number) => call<{ ok: true }>(`/api/chat/${id}`, { method: 'DELETE', token: s.token });

// ---------- educators ----------
export async function claimEducator(s: Session, code: string) {
  await call<{ role: string }>('/api/educator/claim', { method: 'POST', token: s.token, body: JSON.stringify({ code }) });
  set(ROLE, 'educator'); s.role = 'educator';
}
export interface ClassRecord { callsign: string; save: Save | null; profile: Profile | null; updated_at: string }
export const fetchClass = (s: Session) => call<{ players: ClassRecord[] }>('/api/educator/class', { token: s.token }).then((r) => r.players);
