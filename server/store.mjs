// Player storage: Postgres when DATABASE_URL is set (Render), otherwise one JSON
// file (local development, or a Render persistent disk via DATA_DIR).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Store interface:
 *   createPlayer(callsign, pinHash) -> { id, callsign } | null (taken)
 *   findPlayer(callsign) -> { id, callsign, pin_hash } | null
 *   addSession(tokenHash, playerId); sessionPlayer(tokenHash) -> { id, callsign } | null
 *   getSave(playerId) -> object | null
 *   putSave(playerId, save, stats: { xp, solved, badges }, newSolves: [{ key, xp }])
 *   leaderboard(limit) -> [{ callsign, xp, solved, badges, updated_at }]
 *   scoreboard() -> { firstBloods: [{ key, callsign, at }], recent: [{ callsign, key, xp, at }] }
 *   setProfile(playerId, profile); setRole(playerId, role)
 *   players(limit) -> [{ callsign, xp, solved, badges, role, profile, updated_at }]; player(callsign) -> same | null
 *   classRecords() -> [{ callsign, save, profile, updated_at }] (students only)
 *   chatAdd(playerId, text) -> message; chatList(afterId, limit) -> [message]; chatDelete(id)
 *   message: { id, callsign, role, avatar, text, at }
 */
export async function openStore() {
  return process.env.DATABASE_URL ? pgStore(process.env.DATABASE_URL) : fileStore(process.env.DATA_DIR || join(process.cwd(), '.data'));
}

async function pgStore(url) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false }, max: 5 });
  await pool.query(`
    create table if not exists players (
      id serial primary key,
      callsign text not null,
      callsign_key text not null unique,
      pin_hash text not null,
      save jsonb,
      xp integer not null default 0,
      solved integer not null default 0,
      badges integer not null default 0,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create table if not exists sessions (
      token_hash text primary key,
      player_id integer not null references players(id) on delete cascade,
      created_at timestamptz not null default now()
    );
    create table if not exists solves (
      player_id integer not null references players(id) on delete cascade,
      key text not null,
      xp integer not null,
      at timestamptz not null default now(),
      primary key (player_id, key)
    );
    create index if not exists solves_key_at on solves (key, at);
    alter table players add column if not exists profile jsonb;
    alter table players add column if not exists role text not null default 'student';
    create table if not exists chat (
      id serial primary key,
      player_id integer not null references players(id) on delete cascade,
      text text not null,
      at timestamptz not null default now()
    );
  `);
  const MSG = "select c.id, p.callsign, p.role, p.profile->'avatar' as avatar, c.text, c.at from chat c join players p on p.id = c.player_id";
  return {
    kind: 'postgres',
    async createPlayer(callsign, pinHash) {
      const r = await pool.query('insert into players (callsign, callsign_key, pin_hash) values ($1, $2, $3) on conflict (callsign_key) do nothing returning id, callsign, role', [callsign, callsign.toLowerCase(), pinHash]);
      return r.rows[0] ?? null;
    },
    async findPlayer(callsign) {
      const r = await pool.query('select id, callsign, pin_hash, role from players where callsign_key = $1', [callsign.toLowerCase()]);
      return r.rows[0] ?? null;
    },
    async addSession(tokenHash, playerId) {
      await pool.query('insert into sessions (token_hash, player_id) values ($1, $2)', [tokenHash, playerId]);
    },
    async sessionPlayer(tokenHash) {
      const r = await pool.query("select p.id, p.callsign, p.role from sessions s join players p on p.id = s.player_id where s.token_hash = $1 and s.created_at > now() - interval '30 days'", [tokenHash]);
      return r.rows[0] ?? null;
    },
    async getSave(playerId) {
      const r = await pool.query('select save from players where id = $1', [playerId]);
      return r.rows[0]?.save ?? null;
    },
    async putSave(playerId, save, stats, newSolves) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        await c.query('update players set save = $2, xp = $3, solved = $4, badges = $5, updated_at = now() where id = $1', [playerId, save, stats.xp, stats.solved, stats.badges]);
        for (const s of newSolves) await c.query('insert into solves (player_id, key, xp) values ($1, $2, $3) on conflict do nothing', [playerId, s.key, s.xp]);
        await c.query('commit');
      } catch (e) {
        await c.query('rollback');
        throw e;
      } finally {
        c.release();
      }
    },
    async solvedKeys(playerId) {
      const r = await pool.query('select key from solves where player_id = $1', [playerId]);
      return new Set(r.rows.map((x) => x.key));
    },
    async leaderboard(limit) {
      const r = await pool.query('select callsign, xp, solved, badges, updated_at from players order by xp desc, solved desc, updated_at asc limit $1', [limit]);
      return r.rows;
    },
    async scoreboard() {
      const first = await pool.query('select distinct on (s.key) s.key, p.callsign, s.at from solves s join players p on p.id = s.player_id order by s.key, s.at asc');
      const recent = await pool.query('select p.callsign, s.key, s.xp, s.at from solves s join players p on p.id = s.player_id order by s.at desc limit 40');
      return { firstBloods: first.rows, recent: recent.rows };
    },
    async setProfile(playerId, profile) { await pool.query('update players set profile = $2 where id = $1', [playerId, profile]); },
    async setRole(playerId, role) { await pool.query('update players set role = $2 where id = $1', [playerId, role]); },
    async players(limit) {
      const r = await pool.query('select callsign, xp, solved, badges, role, profile, updated_at from players order by xp desc, solved desc limit $1', [limit]);
      return r.rows;
    },
    async player(callsign) {
      const r = await pool.query('select callsign, xp, solved, badges, role, profile, updated_at from players where callsign_key = $1', [callsign.toLowerCase()]);
      return r.rows[0] ?? null;
    },
    async classRecords() {
      const r = await pool.query("select callsign, save, profile, updated_at from players where role = 'student' order by xp desc");
      return r.rows;
    },
    async chatAdd(playerId, text) {
      const r = await pool.query('insert into chat (player_id, text) values ($1, $2) returning id', [playerId, text]);
      return (await pool.query(`${MSG} where c.id = $1`, [r.rows[0].id])).rows[0];
    },
    async chatList(after, limit) {
      const r = await pool.query(`select * from (${MSG} where c.id > $1 order by c.id desc limit $2) m order by id asc`, [after, limit]);
      return r.rows;
    },
    async chatDelete(id) { await pool.query('delete from chat where id = $1', [id]); },
  };
}

function fileStore(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'nmaplab.json');
  let db;
  try { db = JSON.parse(readFileSync(file, 'utf8')); } catch { db = { seq: 0, players: [], sessions: {}, solves: [] }; }
  db.chat ??= []; db.chatSeq ??= 0;
  let timer = null;
  // Write-behind, atomically (temp file then rename), at most every 200 ms.
  const flush = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      writeFileSync(file + '.tmp', JSON.stringify(db));
      renameSync(file + '.tmp', file);
    }, 200);
  };
  const byId = (id) => db.players.find((p) => p.id === id);
  const now = () => new Date().toISOString();
  return {
    kind: 'file',
    async createPlayer(callsign, pinHash) {
      if (db.players.some((p) => p.callsign_key === callsign.toLowerCase())) return null;
      const p = { id: ++db.seq, callsign, callsign_key: callsign.toLowerCase(), pin_hash: pinHash, save: null, xp: 0, solved: 0, badges: 0, role: 'student', profile: null, created_at: now(), updated_at: now() };
      db.players.push(p); flush();
      return { id: p.id, callsign, role: p.role };
    },
    async findPlayer(callsign) {
      const p = db.players.find((x) => x.callsign_key === callsign.toLowerCase());
      return p ? { id: p.id, callsign: p.callsign, pin_hash: p.pin_hash, role: p.role ?? 'student' } : null;
    },
    async addSession(tokenHash, playerId) { db.sessions[tokenHash] = { player_id: playerId, at: Date.now() }; flush(); },
    async sessionPlayer(tokenHash) {
      const s = db.sessions[tokenHash];
      if (!s || Date.now() - s.at > 30 * 864e5) return null;
      const p = byId(s.player_id);
      return p ? { id: p.id, callsign: p.callsign, role: p.role ?? 'student' } : null;
    },
    async getSave(playerId) { return byId(playerId)?.save ?? null; },
    async putSave(playerId, save, stats, newSolves) {
      const p = byId(playerId);
      if (!p) return;
      Object.assign(p, { save, ...stats, updated_at: now() });
      for (const s of newSolves) if (!db.solves.some((x) => x.player_id === playerId && x.key === s.key)) db.solves.push({ player_id: playerId, key: s.key, xp: s.xp, at: now() });
      flush();
    },
    async solvedKeys(playerId) { return new Set(db.solves.filter((s) => s.player_id === playerId).map((s) => s.key)); },
    async leaderboard(limit) {
      return [...db.players].sort((a, b) => b.xp - a.xp || b.solved - a.solved || a.updated_at.localeCompare(b.updated_at))
        .slice(0, limit).map(({ callsign, xp, solved, badges, updated_at }) => ({ callsign, xp, solved, badges, updated_at }));
    },
    async scoreboard() {
      const name = (id) => byId(id)?.callsign ?? '?';
      const first = new Map();
      for (const s of [...db.solves].sort((a, b) => a.at.localeCompare(b.at))) if (!first.has(s.key)) first.set(s.key, { key: s.key, callsign: name(s.player_id), at: s.at });
      const recent = [...db.solves].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40).map((s) => ({ callsign: name(s.player_id), key: s.key, xp: s.xp, at: s.at }));
      return { firstBloods: [...first.values()], recent };
    },
    async setProfile(playerId, profile) { const p = byId(playerId); if (p) { p.profile = profile; flush(); } },
    async setRole(playerId, role) { const p = byId(playerId); if (p) { p.role = role; flush(); } },
    async players(limit) {
      return [...db.players].sort((a, b) => b.xp - a.xp || b.solved - a.solved).slice(0, limit).map(card);
    },
    async player(callsign) { const p = db.players.find((x) => x.callsign_key === callsign.toLowerCase()); return p ? card(p) : null; },
    async classRecords() {
      return db.players.filter((p) => (p.role ?? 'student') === 'student').sort((a, b) => b.xp - a.xp)
        .map((p) => ({ callsign: p.callsign, save: p.save, profile: p.profile ?? null, updated_at: p.updated_at }));
    },
    async chatAdd(playerId, text) {
      const m = { id: ++db.chatSeq, player_id: playerId, text, at: now() };
      db.chat.push(m);
      if (db.chat.length > 2000) db.chat.splice(0, db.chat.length - 2000);
      flush();
      return msg(m);
    },
    async chatList(after, limit) { return db.chat.filter((m) => m.id > after).slice(-limit).map(msg); },
    async chatDelete(id) { const i = db.chat.findIndex((m) => m.id === id); if (i >= 0) { db.chat.splice(i, 1); flush(); } },
  };
  function card(p) { return { callsign: p.callsign, xp: p.xp, solved: p.solved, badges: p.badges, role: p.role ?? 'student', profile: p.profile ?? null, updated_at: p.updated_at }; }
  function msg(m) { const p = byId(m.player_id); return { id: m.id, callsign: p?.callsign ?? '?', role: p?.role ?? 'student', avatar: p?.profile?.avatar ?? null, text: m.text, at: m.at }; }
}
