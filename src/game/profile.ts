// Operator profiles: avatar, short bio, hobbies, skills. Offline the profile lives in
// localStorage next to the save; online it is stored on the server with the player.
import type { Bi } from './types';

export const AVATAR_THEMES = ['cyberpunk', 'fantasy', 'gothic', 'halloween', 'hacker', 'retro'] as const;
export type AvatarTheme = (typeof AVATAR_THEMES)[number];

export const THEME_NAMES: Record<AvatarTheme, Bi> = {
  cyberpunk: ['Cyberpunk', 'Cyberpunk'],
  fantasy: ['Fantasy', 'Φαντασία'],
  gothic: ['Gothic', 'Γοτθικό'],
  halloween: ['Halloween', 'Halloween'],
  hacker: ['Hacker terminal', 'Τερματικό χάκερ'],
  retro: ['8-bit retro', 'Ρετρό 8-bit'],
};

export interface Profile {
  avatar: { theme: AvatarTheme; variant: number };
  bio: string;
  hobbies: string[];
  skills: string[];
}

export const LIMITS = { bio: 280, tag: 24, tags: 8, variants: 6 };

export const blankProfile = (): Profile => ({ avatar: { theme: 'cyberpunk', variant: 0 }, bio: '', hobbies: [], skills: [] });

const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const tags = (a: unknown) => (Array.isArray(a) ? [...new Set(a.map((x) => clean(x, LIMITS.tag)).filter(Boolean))].slice(0, LIMITS.tags) : []);

/** Any input to a valid profile. server/profile.mjs applies the same rules on the server. */
export function sanitizeProfile(p: unknown): Profile {
  const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
  const av = (o.avatar && typeof o.avatar === 'object' ? o.avatar : {}) as Record<string, unknown>;
  const theme = AVATAR_THEMES.includes(av.theme as AvatarTheme) ? (av.theme as AvatarTheme) : 'cyberpunk';
  const variant = Number.isInteger(av.variant) ? Math.max(0, Math.min(LIMITS.variants - 1, av.variant as number)) : 0;
  return { avatar: { theme, variant }, bio: clean(o.bio, LIMITS.bio), hobbies: tags(o.hobbies), skills: tags(o.skills) };
}

/** "a, b ,c" to tags. */
export const splitTags = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

const KEY = 'nmaplab:profile';
const NAME = 'nmaplab:localname';

export function loadProfile(): Profile {
  try { const raw = localStorage.getItem(KEY); return raw ? sanitizeProfile(JSON.parse(raw)) : blankProfile(); } catch { return blankProfile(); }
}
export function storeProfile(p: Profile) { try { localStorage.setItem(KEY, JSON.stringify(sanitizeProfile(p))); } catch { /* session only */ } }

/** The offline callsign, used for exports and the device leaderboard. */
export function localName(): string { try { return localStorage.getItem(NAME) || ''; } catch { return ''; } }
export function storeLocalName(n: string) { try { localStorage.setItem(NAME, n.trim().slice(0, 20)); } catch { /* session only */ } }
