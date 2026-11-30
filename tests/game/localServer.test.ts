// The in-browser server of the static edition answers like server/server.mjs.
import { exportDevice, importDevice, localApi } from '../../src/game/localServer';

class Mem implements Storage {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
}
beforeAll(() => { (globalThis as { localStorage?: Storage }).localStorage = new Mem(); });

const api = (path: string, method = 'GET', body?: unknown, token?: string) => localApi(path, method, body, token) as Promise<Record<string, any>>;

test('accounts, saves, leaderboard, first bloods', async () => {
  const a = await api('/api/register', 'POST', { callsign: 'neo', pin: '1234' });
  await expect(api('/api/register', 'POST', { callsign: 'NEO', pin: '9999' })).rejects.toThrow('taken');
  await expect(api('/api/login', 'POST', { callsign: 'neo', pin: '0000' })).rejects.toThrow('Wrong callsign or PIN');
  const again = await api('/api/login', 'POST', { callsign: 'Neo', pin: '1234' });
  expect(again.callsign).toBe('neo');
  await api('/api/save', 'PUT', { save: { done: ['first-contact:scan'], xp: { 'first-contact:scan': 500 } } }, a.token);
  expect((await api('/api/me', 'GET', undefined, again.token)).save.done).toEqual(['first-contact:scan']);
  expect((await api('/api/leaderboard')).players[0]).toMatchObject({ callsign: 'neo', xp: 60 });
  expect((await api('/api/scoreboard')).firstBloods[0]).toMatchObject({ key: 'first-contact:scan', callsign: 'neo' });
  await expect(api('/api/save', 'PUT', { save: {} }, 'not-a-token')).rejects.toThrow('Sign in again');
});

test('profiles, chat and the device educator code', async () => {
  const s = await api('/api/login', 'POST', { callsign: 'neo', pin: '1234' });
  const e = await api('/api/register', 'POST', { callsign: 'prof', pin: 'abcd' });
  const p = await api('/api/profile', 'PUT', { profile: { avatar: { theme: 'retro', variant: 2 }, bio: 'hi', hobbies: ['a'], skills: [] } }, s.token);
  expect(p.profile.avatar).toEqual({ theme: 'retro', variant: 2 });
  expect((await api('/api/players/neo')).profile.bio).toBe('hi');
  const m = await api('/api/chat', 'POST', { text: 'hello' }, s.token);
  expect(m.message).toMatchObject({ callsign: 'neo', avatar: { theme: 'retro' } });
  expect((await api(`/api/chat?after=${m.message.id - 1}`)).messages).toHaveLength(1);
  await expect(api(`/api/chat/${m.message.id}`, 'DELETE', undefined, s.token)).rejects.toThrow('Educators only');
  // First educator on the device sets the code; the next one must know it.
  expect((await api('/api/educator/claim', 'POST', { code: 'class-2026' }, e.token)).role).toBe('educator');
  await expect(api('/api/educator/claim', 'POST', { code: 'guess' }, s.token)).rejects.toThrow('Wrong educator code');
  const cls = await api('/api/educator/class', 'GET', undefined, e.token);
  expect(cls.players.map((x: { callsign: string }) => x.callsign)).toEqual(['neo']);
  await api(`/api/chat/${m.message.id}`, 'DELETE', undefined, e.token);
  expect((await api('/api/chat')).messages).toHaveLength(0);
});

test('a device backup restores every operator', async () => {
  const backup = exportDevice();
  expect(backup).not.toContain('"sessions":{"'); // sign-ins are not exported
  localStorage.clear();
  expect((await api('/api/players')).players).toHaveLength(0);
  expect(importDevice(backup)).toBe(2);
  expect((await api('/api/players')).players.map((x: { callsign: string }) => x.callsign).sort()).toEqual(['neo', 'prof']);
  expect((await api('/api/login', 'POST', { callsign: 'neo', pin: '1234' })).callsign).toBe('neo');
  expect(importDevice('{}')).toBe('not an NmapLab device backup');
});
