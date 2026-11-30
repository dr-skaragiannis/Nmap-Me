// Colour themes: "night" (the operations console) and "framework" (after frame.work).
export type Theme = 'night' | 'framework';
const KEY = 'nmaplab:theme';

export function loadTheme(): Theme {
  try { return localStorage.getItem(KEY) === 'framework' ? 'framework' : 'night'; } catch { return 'night'; }
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(KEY, t); } catch { /* session only */ }
}
