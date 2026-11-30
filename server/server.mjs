// NmapLab web server: serves the built game (dist/) and a small JSON API for
// players, saves, the leaderboard and the CTF scoreboard. No framework; Node 20+.
import { createServer } from 'node:http';
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { openStore } from './store.mjs';
import { cleanChat, sanitizeProfile } from './profile.mjs';

const scrypt = promisify(scryptCb);
const PORT = Number(process.env.PORT) || 8080;
const DIST = resolve(process.env.DIST_DIR || 'dist');
const MAX_BODY = 96 * 1024;
// Educators unlock their dashboard with this code (Settings → educator). Unset: nobody can become an educator.
const EDUCATOR_CODE = process.env.EDUCATOR_CODE || '';
// The static edition on GitHub Pages calls this API from another origin. Bearer tokens, no cookies,
// so allowing any origin exposes nothing extra; set ALLOW_ORIGIN to a list to narrow it.
const ALLOW_ORIGIN = (process.env.ALLOW_ORIGIN || '*').split(',').map((x) => x.trim()).filter(Boolean);

const store = await openStore();

// ---------- helpers ----------
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

async function hashPin(pin) {
  const salt = randomBytes(16);
  const key = await scrypt(pin, salt, 32);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
async function checkPin(pin, stored) {
  const [, saltHex, keyHex] = String(stored).split('$');
  if (!saltHex || !keyHex) return false;
  const key = await scrypt(pin, Buffer.from(saltHex, 'hex'), 32);
  const want = Buffer.from(keyHex, 'hex');
  return want.length === key.length && timingSafeEqual(key, want);
}

const CALLSIGN = /^[\p{L}\p{N}_.-]{3,20}$/u;
const PIN = /^.{4,32}$/u;
const KEY = /^[a-z0-9-]{1,40}:[a-z0-9-]{1,40}$/;

/** Score figures are recomputed from the save; per-objective XP is capped. */
function stats(save) {
  const done = Array.isArray(save?.done) ? save.done.filter((k) => typeof k === 'string' && KEY.test(k)) : [];
  const xpMap = save?.xp && typeof save.xp === 'object' ? save.xp : {};
  let xp = 0;
  const solves = [];
  for (const k of new Set(done)) {
    const v = Math.max(0, Math.min(60, Math.round(Number(xpMap[k]) || 0)));
    xp += v;
    solves.push({ key: k, xp: v });
  }
  const badges = Array.isArray(save?.badges) ? new Set(save.badges.filter((b) => typeof b === 'string' && b.length < 40)).size : 0;
  return { xp, solved: solves.length, badges, solves };
}

// Tiny fixed-window rate limiter per client address.
const hits = new Map();
function limited(ip, bucket, max, windowMs) {
  const k = `${bucket}:${ip}`, now = Date.now();
  const h = hits.get(k);
  if (!h || now - h.start > windowMs) { hits.set(k, { start: now, n: 1 }); return false; }
  return ++h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (now - h.start > 120_000) hits.delete(k); }, 60_000).unref();

const clientIp = (req) => (String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?');

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
};

function cors(req) {
  const origin = String(req.headers.origin || '');
  if (!origin) return {};
  const ok = ALLOW_ORIGIN.includes('*') || ALLOW_ORIGIN.includes(origin);
  return ok ? { 'Access-Control-Allow-Origin': ALLOW_ORIGIN.includes('*') ? '*' : origin, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Max-Age': '600', Vary: 'Origin' } : {};
}

function send(res, status, body, headers = {}) {
  const json = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, { ...SECURITY, ...(res.cors ?? {}), ...(json ? { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } : {}), ...headers });
  res.end(json ? JSON.stringify(body) : body);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw Object.assign(new Error('body too large'), { status: 413 });
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw Object.assign(new Error('invalid JSON'), { status: 400 }); }
}

async function auth(req) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(String(req.headers.authorization || ''));
  return m ? store.sessionPlayer(sha256(m[1])) : null;
}

async function newSession(player) {
  const token = randomBytes(32).toString('base64url');
  await store.addSession(sha256(token), player.id);
  return token;
}

// ---------- API ----------
async function api(req, res, path) {
  const ip = clientIp(req);
  if (path === '/api/health') return send(res, 200, { ok: true, store: store.kind });

  if ((path === '/api/register' || path === '/api/login') && req.method === 'POST') {
    if (limited(ip, 'auth', 10, 60_000)) return send(res, 429, { error: 'Too many attempts. Wait a minute.' });
    const { callsign, pin } = await readJson(req);
    if (typeof callsign !== 'string' || !CALLSIGN.test(callsign)) return send(res, 400, { error: 'Callsign: 3–20 letters, digits, _ . -' });
    if (typeof pin !== 'string' || !PIN.test(pin)) return send(res, 400, { error: 'PIN: 4–32 characters' });
    if (path === '/api/register') {
      const p = await store.createPlayer(callsign, await hashPin(pin));
      if (!p) return send(res, 409, { error: 'That callsign is taken.' });
      return send(res, 201, { token: await newSession(p), callsign: p.callsign, role: p.role, save: null });
    }
    const p = await store.findPlayer(callsign);
    if (!p || !(await checkPin(pin, p.pin_hash))) return send(res, 401, { error: 'Wrong callsign or PIN.' });
    return send(res, 200, { token: await newSession(p), callsign: p.callsign, role: p.role, save: await store.getSave(p.id) });
  }

  if (path === '/api/me' && req.method === 'GET') {
    const p = await auth(req);
    if (!p) return send(res, 401, { error: 'Sign in again.' });
    return send(res, 200, { callsign: p.callsign, role: p.role, save: await store.getSave(p.id) });
  }

  if (path === '/api/save' && req.method === 'PUT') {
    if (limited(ip, 'save', 120, 60_000)) return send(res, 429, { error: 'Slow down.' });
    const p = await auth(req);
    if (!p) return send(res, 401, { error: 'Sign in again.' });
    const { save } = await readJson(req);
    if (!save || typeof save !== 'object' || Array.isArray(save)) return send(res, 400, { error: 'save must be an object' });
    const s = stats(save);
    const known = await store.solvedKeys(p.id);
    await store.putSave(p.id, save, { xp: s.xp, solved: s.solved, badges: s.badges }, s.solves.filter((x) => !known.has(x.key)));
    return send(res, 200, { ok: true, xp: s.xp, solved: s.solved });
  }

  if (path === '/api/leaderboard' && req.method === 'GET') return send(res, 200, { players: await store.leaderboard(100) });

  // ----- profiles -----
  if (path === '/api/profile' && req.method === 'PUT') {
    if (limited(ip, 'profile', 30, 60_000)) return send(res, 429, { error: 'Slow down.' });
    const p = await auth(req);
    if (!p) return send(res, 401, { error: 'Sign in again.' });
    const profile = sanitizeProfile((await readJson(req)).profile);
    await store.setProfile(p.id, profile);
    return send(res, 200, { profile });
  }
  if (path === '/api/players' && req.method === 'GET') return send(res, 200, { players: await store.players(200) });
  const one = /^\/api\/players\/([^/]{1,60})$/.exec(path);
  if (one && req.method === 'GET') {
    let name;
    try { name = decodeURIComponent(one[1]); } catch { return send(res, 400, { error: 'bad name' }); }
    const card = CALLSIGN.test(name) ? await store.player(name) : null;
    return card ? send(res, 200, card) : send(res, 404, { error: 'No such operator.' });
  }

  // ----- chat: one room for the class, polled every few seconds -----
  if (path === '/api/chat' && req.method === 'GET') {
    const after = Math.max(0, Math.floor(Number(new URL(req.url, 'http://x').searchParams.get('after')) || 0));
    return send(res, 200, { messages: await store.chatList(after, 100) });
  }
  if (path === '/api/chat' && req.method === 'POST') {
    const p = await auth(req);
    if (!p) return send(res, 401, { error: 'Sign in to chat.' });
    if (limited(`${ip}:${p.id}`, 'chat', 12, 30_000)) return send(res, 429, { error: 'Too many messages. Wait a few seconds.' });
    const text = cleanChat((await readJson(req)).text);
    if (!text) return send(res, 400, { error: 'Empty message.' });
    return send(res, 201, { message: await store.chatAdd(p.id, text) });
  }
  const del = /^\/api\/chat\/(\d{1,10})$/.exec(path);
  if (del && req.method === 'DELETE') {
    const p = await auth(req);
    if (!p || p.role !== 'educator') return send(res, 403, { error: 'Educators only.' });
    await store.chatDelete(Number(del[1]));
    return send(res, 200, { ok: true });
  }

  // ----- educators -----
  if (path === '/api/educator/claim' && req.method === 'POST') {
    if (limited(ip, 'claim', 5, 60_000)) return send(res, 429, { error: 'Too many attempts. Wait a minute.' });
    const p = await auth(req);
    if (!p) return send(res, 401, { error: 'Sign in again.' });
    const { code } = await readJson(req);
    const a = Buffer.from(String(code ?? '')), b = Buffer.from(EDUCATOR_CODE);
    if (!EDUCATOR_CODE || a.length !== b.length || !timingSafeEqual(a, b)) return send(res, 403, { error: 'Wrong educator code.' });
    await store.setRole(p.id, 'educator');
    return send(res, 200, { role: 'educator' });
  }
  if (path === '/api/educator/class' && req.method === 'GET') {
    const p = await auth(req);
    if (!p || p.role !== 'educator') return send(res, 403, { error: 'Educators only.' });
    return send(res, 200, { players: await store.classRecords() });
  }
  if (path === '/api/scoreboard' && req.method === 'GET') return send(res, 200, await store.scoreboard());

  return send(res, 404, { error: 'not found' });
}

// ---------- static files ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

async function file(res, path) {
  let decoded;
  try { decoded = decodeURIComponent(path); } catch { return send(res, 400, 'bad request', { 'Content-Type': 'text/plain' }); }
  const target = normalize(join(DIST, decoded));
  if (target !== DIST && !target.startsWith(DIST + sep)) return send(res, 403, 'forbidden', { 'Content-Type': 'text/plain' });
  let p = target;
  try { if ((await stat(p)).isDirectory()) p = join(p, 'index.html'); } catch { p = join(DIST, 'index.html'); } // SPA fallback
  try {
    const body = await readFile(p);
    const hashed = p.includes(`${join(DIST, 'assets')}`);
    return send(res, 200, body, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream', 'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache' });
  } catch {
    return send(res, 404, 'not found', { 'Content-Type': 'text/plain' });
  }
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://x');
    if (url.pathname.startsWith('/api/')) {
      res.cors = cors(req);
      if (req.method === 'OPTIONS') return send(res, 204, '');
      return await api(req, res, url.pathname);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed', { 'Content-Type': 'text/plain' });
    return await file(res, url.pathname);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) send(res, status, { error: status === 500 ? 'server error' : e.message });
  }
}).listen(PORT, () => console.log(`NmapLab on :${PORT} (store: ${store.kind}, static: ${DIST}, educator code: ${EDUCATOR_CODE ? 'set' : 'not set'})`));
