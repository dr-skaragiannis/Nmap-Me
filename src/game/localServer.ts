// The class server's API, run inside the browser for the static edition (GitHub Pages, or html/
// opened from disk). Same routes and answers as server/server.mjs, stored in localStorage, so on a
// shared lab computer the game has accounts, a leaderboard with first bloods, profiles, a chat
// (shared between the tabs of this browser) and the educator view, with no server at all.
import { sanitizeProfile } from './profile';

const KEY = 'nmaplab:localdb';
const CALLSIGN = /^[\p{L}\p{N}_.-]{3,20}$/u;
const PIN = /^.{4,32}$/u;
const SKEY = /^[a-z0-9-]{1,40}:[a-z0-9-]{1,40}$/;

interface Player {
  id: number; callsign: string; key: string; salt: string; pin: string; role: 'student' | 'educator';
  save: unknown; xp: number; solved: number; badges: number; profile: unknown; created_at: string; updated_at: string;
}
interface Db {
  v: 1; seq: number; chatSeq: number; players: Player[];
  sessions: Record<string, { player_id: number; at: number }>;
  solves: { player_id: number; key: string; xp: number; at: string }[];
  chat: { id: number; player_id: number; text: string; at: string }[];
  /** SHA-256 of this device's educator code, set by the first educator who claims. */
  educator?: { salt: string; hash: string };
}

const empty = (): Db => ({ v: 1, seq: 0, chatSeq: 0, players: [], sessions: {}, solves: [], chat: [] });
function load(): Db {
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.v === 1) return { ...empty(), ...d }; } catch { /* fresh */ }
  return empty();
}
function store(db: Db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { throw Object.assign(new Error('Browser storage is full or blocked: progress cannot be saved on this device.'), { status: 507 }); }
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const rand = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)).buffer);
/** PINs are salted and stretched; this is a shared lab PC, not a bank, but nobody should read them back. */
async function hashPin(pin: string, salt: string) {
  let h = `${salt}:${pin}`;
  for (let i = 0; i < 2000; i++) h = await sha(h);
  return h;
}
const now = () => new Date().toISOString();

function stats(save: unknown) {
  const s = (save && typeof save === 'object' ? save : {}) as { done?: unknown; xp?: Record<string, unknown>; badges?: unknown };
  const done = Array.isArray(s.done) ? s.done.filter((k): k is string => typeof k === 'string' && SKEY.test(k)) : [];
  const xpMap = s.xp && typeof s.xp === 'object' ? s.xp : {};
  let xp = 0;
  const solves: { key: string; xp: number }[] = [];
  for (const k of new Set(done)) {
    const v = Math.max(0, Math.min(60, Math.round(Number(xpMap[k]) || 0)));
    xp += v; solves.push({ key: k, xp: v });
  }
  const badges = Array.isArray(s.badges) ? new Set(s.badges.filter((b) => typeof b === 'string' && b.length < 40)).size : 0;
  return { xp, solved: solves.length, badges, solves };
}
const cleanChat = (s: unknown) => (typeof s === 'string' ? s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 500) : '');
const card = (p: Player) => ({ callsign: p.callsign, xp: p.xp, solved: p.solved, badges: p.badges, role: p.role, profile: p.profile ?? null, updated_at: p.updated_at });

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const fail = (status: number, msg: string): never => { throw new HttpError(status, msg); };

async function auth(db: Db, token?: string) {
  if (!token) return null;
  const s = db.sessions[await sha(token)];
  if (!s || Date.now() - s.at > 30 * 864e5) return null;
  return db.players.find((p) => p.id === s.player_id) ?? null;
}
async function session(db: Db, p: Player) {
  const token = rand(32);
  db.sessions[await sha(token)] = { player_id: p.id, at: Date.now() };
  return token;
}

/** Answers one API call like the server would. Throws an Error with the server's message on 4xx. */
export async function localApi(path: string, method: string, body: unknown, token?: string): Promise<unknown> {
  const db = load();
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const url = new URL(path, 'http://local');
  const p = url.pathname;
  {
    if (p === '/api/health') return { ok: true, store: 'browser' };

    if ((p === '/api/register' || p === '/api/login') && method === 'POST') {
      const callsign = typeof b.callsign === 'string' ? b.callsign : '', pin = typeof b.pin === 'string' ? b.pin : '';
      if (!CALLSIGN.test(callsign)) fail(400, 'Callsign: 3–20 letters, digits, _ . -');
      if (!PIN.test(pin)) fail(400, 'PIN: 4–32 characters');
      const key = callsign.toLowerCase();
      if (p === '/api/register') {
        if (db.players.some((x) => x.key === key)) fail(409, 'That callsign is taken.');
        const salt = rand(16);
        const pl: Player = { id: ++db.seq, callsign, key, salt, pin: await hashPin(pin, salt), role: 'student', save: null, xp: 0, solved: 0, badges: 0, profile: null, created_at: now(), updated_at: now() };
        db.players.push(pl);
        const t = await session(db, pl); store(db);
        return { token: t, callsign, role: pl.role, save: null };
      }
      const pl = db.players.find((x) => x.key === key);
      if (!pl || (await hashPin(pin, pl.salt)) !== pl.pin) fail(401, 'Wrong callsign or PIN.');
      const t = await session(db, pl!); store(db);
      return { token: t, callsign: pl!.callsign, role: pl!.role, save: pl!.save };
    }

    if (p === '/api/me' && method === 'GET') {
      const pl = await auth(db, token) ?? fail(401, 'Sign in again.');
      return { callsign: pl.callsign, role: pl.role, save: pl.save };
    }
    if (p === '/api/save' && method === 'PUT') {
      const pl = await auth(db, token) ?? fail(401, 'Sign in again.');
      if (!b.save || typeof b.save !== 'object' || Array.isArray(b.save)) fail(400, 'save must be an object');
      const s = stats(b.save);
      const known = new Set(db.solves.filter((x) => x.player_id === pl.id).map((x) => x.key));
      Object.assign(pl, { save: b.save, xp: s.xp, solved: s.solved, badges: s.badges, updated_at: now() });
      for (const x of s.solves) if (!known.has(x.key)) db.solves.push({ player_id: pl.id, key: x.key, xp: x.xp, at: now() });
      store(db);
      return { ok: true, xp: s.xp, solved: s.solved };
    }

    if (p === '/api/leaderboard' && method === 'GET')
      return { players: [...db.players].sort((a, c) => c.xp - a.xp || c.solved - a.solved || a.updated_at.localeCompare(c.updated_at)).slice(0, 100).map(({ callsign, xp, solved, badges, updated_at }) => ({ callsign, xp, solved, badges, updated_at })) };
    if (p === '/api/scoreboard' && method === 'GET') {
      const name = (id: number) => db.players.find((x) => x.id === id)?.callsign ?? '?';
      const first = new Map<string, { key: string; callsign: string; at: string }>();
      for (const s of [...db.solves].sort((a, c) => a.at.localeCompare(c.at))) if (!first.has(s.key)) first.set(s.key, { key: s.key, callsign: name(s.player_id), at: s.at });
      const recent = [...db.solves].sort((a, c) => c.at.localeCompare(a.at)).slice(0, 40).map((s) => ({ callsign: name(s.player_id), key: s.key, xp: s.xp, at: s.at }));
      return { firstBloods: [...first.values()], recent };
    }

    if (p === '/api/profile' && method === 'PUT') {
      const pl = await auth(db, token) ?? fail(401, 'Sign in again.');
      pl.profile = sanitizeProfile(b.profile); store(db);
      return { profile: pl.profile };
    }
    if (p === '/api/players' && method === 'GET') return { players: [...db.players].sort((a, c) => c.xp - a.xp || c.solved - a.solved).map(card) };
    const one = /^\/api\/players\/([^/]{1,60})$/.exec(p);
    if (one && method === 'GET') {
      const name = decodeURIComponent(one[1]).toLowerCase();
      const pl = db.players.find((x) => x.key === name) ?? fail(404, 'No such operator.');
      return card(pl);
    }

    if (p === '/api/chat' && method === 'GET') {
      const after = Math.max(0, Math.floor(Number(url.searchParams.get('after')) || 0));
      return { messages: db.chat.filter((m) => m.id > after).slice(-100).map((m) => msg(db, m)) };
    }
    if (p === '/api/chat' && method === 'POST') {
      const pl = await auth(db, token) ?? fail(401, 'Sign in to chat.');
      const text = cleanChat(b.text) || fail(400, 'Empty message.');
      const m = { id: ++db.chatSeq, player_id: pl.id, text, at: now() };
      db.chat.push(m);
      if (db.chat.length > 1000) db.chat.splice(0, db.chat.length - 1000);
      store(db);
      return { message: msg(db, m) };
    }
    const del = /^\/api\/chat\/(\d{1,10})$/.exec(p);
    if (del && method === 'DELETE') {
      const pl = await auth(db, token);
      if (!pl || pl.role !== 'educator') fail(403, 'Educators only.');
      db.chat = db.chat.filter((m) => m.id !== Number(del[1])); store(db);
      return { ok: true };
    }

    if (p === '/api/educator/claim' && method === 'POST') {
      const pl = await auth(db, token) ?? fail(401, 'Sign in again.');
      const code = typeof b.code === 'string' ? b.code : '';
      if (code.length < 4) fail(400, 'Educator code: at least 4 characters.');
      // The first educator on this device chooses the code; everyone after must know it.
      if (!db.educator) { const salt = rand(16); db.educator = { salt, hash: await hashPin(code, salt) }; }
      else if ((await hashPin(code, db.educator.salt)) !== db.educator.hash) fail(403, 'Wrong educator code.');
      pl.role = 'educator'; store(db);
      return { role: 'educator' };
    }
    if (p === '/api/educator/class' && method === 'GET') {
      const pl = await auth(db, token);
      if (!pl || pl.role !== 'educator') fail(403, 'Educators only.');
      return { players: db.players.filter((x) => x.role === 'student').sort((a, c) => c.xp - a.xp).map((x) => ({ callsign: x.callsign, save: x.save, profile: x.profile ?? null, updated_at: x.updated_at })) };
    }
  }
  return fail(404, 'not found');
}

function msg(db: Db, m: Db['chat'][number]) {
  const p = db.players.find((x) => x.id === m.player_id);
  const prof = p?.profile as { avatar?: unknown } | null | undefined;
  return { id: m.id, callsign: p?.callsign ?? '?', role: p?.role ?? 'student', avatar: prof?.avatar ?? null, text: m.text, at: m.at };
}

/** Is there a device educator code yet? (The claim form explains who sets it.) */
export const deviceHasEducator = () => !!load().educator;

// ---------- backup of the whole device class ----------
export const BACKUP_FORMAT = 'nmaplab-device';
export function exportDevice(): string {
  const db = load();
  // Sessions stay behind: a restored backup signs everyone in again.
  return JSON.stringify({ format: BACKUP_FORMAT, version: 1, exported: now(), db: { ...db, sessions: {} } });
}
/** Restores a device backup. Returns the number of operators, or an error message. */
export function importDevice(text: string): number | string {
  let j: { format?: string; db?: Db };
  try { j = JSON.parse(text); } catch { return 'not a JSON file'; }
  if (j?.format !== BACKUP_FORMAT || !j.db || j.db.v !== 1 || !Array.isArray(j.db.players)) return 'not an NmapLab device backup';
  const cur = load();
  store({ ...empty(), ...j.db, sessions: cur.sessions });
  return j.db.players.length;
}
