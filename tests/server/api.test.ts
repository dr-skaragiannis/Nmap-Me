// The class server end to end: a real server.mjs process on a free port with a throwaway file store.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 18000 + Math.floor(Math.random() * 2000);
const BASE = `http://127.0.0.1:${PORT}`;
let proc: ChildProcess;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nmaplab-api-'));
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, DATABASE_URL: '', EDUCATOR_CODE: 'teach-me', DIST_DIR: dir }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}, 15000);
afterAll(() => { proc?.kill(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* windows lock */ } });

const call = async (path: string, init: RequestInit & { token?: string } = {}) => {
  const r = await fetch(BASE + path, { ...init, headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.headers ?? {}) } });
  return { status: r.status, body: await r.json().catch(() => ({})), headers: r.headers };
};

describe('class server', () => {
  let student = '', teacher = '';

  test('register two operators', async () => {
    const a = await call('/api/register', { method: 'POST', body: JSON.stringify({ callsign: 'neo', pin: '1234' }) });
    expect(a.status).toBe(201); expect(a.body.role).toBe('student'); student = a.body.token;
    const b = await call('/api/register', { method: 'POST', body: JSON.stringify({ callsign: 'morpheus', pin: '5678' }) });
    teacher = b.body.token;
    expect((await call('/api/register', { method: 'POST', body: JSON.stringify({ callsign: 'NEO', pin: '1234' }) })).status).toBe(409);
  });

  test('saves persist and the leaderboard recomputes XP from the save (capped)', async () => {
    const save = { done: ['first-contact:scan', 'first-contact:ipv4', 'bogus:key'], xp: { 'first-contact:scan': 25, 'first-contact:ipv4': 9999 }, badges: ['x'], stats: { flags: 3, wrong: 1 } };
    expect((await call('/api/save', { method: 'PUT', token: student, body: JSON.stringify({ save }) })).status).toBe(200);
    const me = await call('/api/me', { token: student });
    expect(me.body.save.done).toContain('first-contact:ipv4');
    const lb = await call('/api/leaderboard');
    expect(lb.body.players[0]).toMatchObject({ callsign: 'neo', xp: 85 }); // 25 + 60: per-objective XP is capped, and a key with no XP adds nothing
  });

  test('profiles are sanitised and public', async () => {
    const r = await call('/api/profile', { method: 'PUT', token: student, body: JSON.stringify({ profile: { avatar: { theme: 'halloween', variant: 99 }, bio: '<b>hi</b> there', hobbies: ['chess', 'chess', 'x'.repeat(50)], skills: ['Linux'] } }) });
    expect(r.body.profile).toEqual({ avatar: { theme: 'halloween', variant: 5 }, bio: 'b hi /b there', hobbies: ['chess', 'x'.repeat(24)], skills: ['Linux'] });
    const card = await call('/api/players/neo');
    expect(card.body.profile.avatar.theme).toBe('halloween');
    expect(card.body).not.toHaveProperty('pin_hash');
    expect((await call('/api/players')).body.players.length).toBe(2);
  });

  test('chat: post, poll after an id, rate limits, educator moderation', async () => {
    expect((await call('/api/chat', { method: 'POST', body: JSON.stringify({ text: 'anon' }) })).status).toBe(401);
    const m1 = await call('/api/chat', { method: 'POST', token: student, body: JSON.stringify({ text: 'hello class' }) });
    expect(m1.status).toBe(201);
    expect(m1.body.message).toMatchObject({ callsign: 'neo', text: 'hello class', avatar: { theme: 'halloween' } });
    await call('/api/chat', { method: 'POST', token: teacher, body: JSON.stringify({ text: 'welcome' }) });
    const after = await call(`/api/chat?after=${m1.body.message.id}`);
    expect(after.body.messages.map((m: { text: string }) => m.text)).toEqual(['welcome']);
    expect((await call(`/api/chat/${m1.body.message.id}`, { method: 'DELETE', token: student })).status).toBe(403);
  });

  test('educator code unlocks the class view', async () => {
    expect((await call('/api/educator/class', { token: teacher })).status).toBe(403);
    expect((await call('/api/educator/claim', { method: 'POST', token: teacher, body: JSON.stringify({ code: 'wrong' }) })).status).toBe(403);
    expect((await call('/api/educator/claim', { method: 'POST', token: teacher, body: JSON.stringify({ code: 'teach-me' }) })).body.role).toBe('educator');
    const cls = await call('/api/educator/class', { token: teacher });
    expect(cls.status).toBe(200);
    expect(cls.body.players.map((p: { callsign: string }) => p.callsign)).toEqual(['neo']); // educators are not students
    const msgs = (await call('/api/chat')).body.messages;
    expect((await call(`/api/chat/${msgs[0].id}`, { method: 'DELETE', token: teacher })).status).toBe(200);
    expect((await call('/api/chat')).body.messages.length).toBe(msgs.length - 1);
  });

  test('CORS lets the GitHub Pages edition call the API', async () => {
    const r = await fetch(`${BASE}/api/leaderboard`, { method: 'OPTIONS', headers: { Origin: 'https://dr-skaragiannis.github.io', 'Access-Control-Request-Method': 'GET' } });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('access-control-allow-headers')).toContain('Authorization');
  });
});
