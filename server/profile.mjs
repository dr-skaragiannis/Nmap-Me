// Server copy of src/game/profile.ts sanitizeProfile: the same limits, so a
// hand-made request cannot store more than the game's own form allows.
export const AVATAR_THEMES = ['cyberpunk', 'fantasy', 'gothic', 'halloween', 'hacker', 'retro'];
const LIMITS = { bio: 280, tag: 24, tags: 8, variants: 6 };

const clean = (s, max) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const tags = (a) => (Array.isArray(a) ? [...new Set(a.map((x) => clean(x, LIMITS.tag)).filter(Boolean))].slice(0, LIMITS.tags) : []);

export function sanitizeProfile(p) {
  const o = p && typeof p === 'object' ? p : {};
  const av = o.avatar && typeof o.avatar === 'object' ? o.avatar : {};
  const theme = AVATAR_THEMES.includes(av.theme) ? av.theme : 'cyberpunk';
  const variant = Number.isInteger(av.variant) ? Math.max(0, Math.min(LIMITS.variants - 1, av.variant)) : 0;
  return { avatar: { theme, variant }, bio: clean(o.bio, LIMITS.bio), hobbies: tags(o.hobbies), skills: tags(o.skills) };
}

/** Chat text: one line or a few, no control characters, at most 500 characters. */
export const cleanChat = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 500) : '');
