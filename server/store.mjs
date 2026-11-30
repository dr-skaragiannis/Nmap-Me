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
  `);
  return {
    kind: 'postgres',
    async createPlayer(callsign, pinHash) {
      const r = await pool.query('insert into players (callsign, callsign_key, pin_hash) values ($1, $2, $3) on conflict (callsign_key) do nothing returning id, callsign', [callsign, callsign.toLowerCase(), pinHash]);
      return r.rows[0] ?? null;
    },
    async findPlayer(callsign) {
      const r = await pool.query('select id, callsign, pin_hash from players where callsign_key = $1', [callsign.toLowerCase()]);
      return r.rows[0] ?? null;
    },
    async addSession(tokenHash, playerId) {
      await pool.query('insert into sessions (token_hash, player_id) values ($1, $2)', [tokenHash, playerId]);
    },
    async sessionPlayer(tokenHash) {
      const r = await pool.query("select p.id, p.callsign from sessions s join players p on p.id = s.player_id where s.token_hash = $1 and s.created_at > now() - interval '30 days'", [tokenHash]);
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
  };
}

function fileStore(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'nmaplab.json');
  let db;
  try { db = JSON.parse(readFileSync(file, 'utf8')); } catch { db = { seq: 0, players: [], sessions: {}, solves: [] }; }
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
      const p = { id: ++db.seq, callsign, callsign_key: callsign.toLowerCase(), pin_hash: pinHash, save: null, xp: 0, solved: 0, badges: 0, created_at: now(), updated_at: now() };
      db.players.push(p); flush();
      return { id: p.id, callsign };
    },
    async findPlayer(callsign) {
      const p = db.players.find((x) => x.callsign_key === callsign.toLowerCase());
      return p ? { id: p.id, callsign: p.callsign, pin_hash: p.pin_hash } : null;
    },
    async addSession(tokenHash, playerId) { db.sessions[tokenHash] = { player_id: playerId, at: Date.now() }; flush(); },
    async sessionPlayer(tokenHash) {
      const s = db.sessions[tokenHash];
      if (!s || Date.now() - s.at > 30 * 864e5) return null;
      const p = byId(s.player_id);
      return p ? { id: p.id, callsign: p.callsign } : null;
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
  };
}
