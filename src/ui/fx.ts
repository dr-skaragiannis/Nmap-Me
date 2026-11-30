// Feedback layer: Sakuga VFX effects (re-themed for the dark HUD), trauma-based
// screen shake and a few synthesised sounds, fired in tiers from one place.

interface SakugaFX {
  P: { fill: string; shade: string; line: string; accent: string; ink: string; sfx: [string, string] };
  calm: boolean;
  burst(x: number, y: number, o?: { r?: number; spikes?: number; life?: number }): void;
  puff(x: number, y: number, o?: { n?: number; size?: number; vx?: number; vy?: number; life?: number }): void;
  shards(x: number, y: number, o?: { n?: number; speed?: number; size?: number; dir?: number; arc?: number }): void;
  ring(x: number, y: number, o?: { rx?: number; ry?: number; life?: number; w?: number }): void;
  slash(x: number, y: number, o?: { len?: number; ang?: number; thick?: number; col?: string }): void;
  lines(x: number, y: number, o?: { n?: number; dir?: number; len?: number; spread?: number }): void;
  ticks(x: number, y: number, o?: { n?: number; r?: number; len?: number; dir?: number }): void;
  kira(x: number, y: number, o?: { r?: number; col?: string }): void;
  wob(x: number, y: number, o?: { dir?: number; r?: number }): void;
  sfx(word: 'don' | 'kachi' | 'shu' | 'pon' | 'zuza' | 'gogo', x: number, y: number, o?: { size?: number; rot?: number; col?: string; edge?: string }): void;
}

const fx = (): SakugaFX | undefined => (globalThis as { SakugaFX?: SakugaFX }).SakugaFX;

// Two tones and a line per theme, as the Sakuga rules ask.
const PALETTES = {
  night: { fill: '#f3f8ff', shade: '#5ef2ff', line: '#0a1230', accent: '#ff3d7f', ink: '#0a1230', sfx: ['#ff3d7f', '#0a1230'] },
  framework: { fill: '#ffffff', shade: '#ffc4a8', line: '#1b1b1b', accent: '#f15a22', ink: '#1b1b1b', sfx: ['#f15a22', '#1b1b1b'] },
};
function theme() {
  const f = fx();
  if (f) Object.assign(f.P, PALETTES[document.documentElement.dataset.theme === 'framework' ? 'framework' : 'night']);
  return f;
}

// The sakuga components draw with the same palette, so keep it on the active theme from the start.
if (typeof document !== 'undefined') {
  theme();
  new MutationObserver(() => theme()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

export const settings = { sound: true, shake: true, effects: true };

// ---- screen shake: trauma decays in real time, offset is trauma² × summed sines
let trauma = 0, shakeEl: HTMLElement | null = null, raf = 0, last = 0, phase = 0;
export function bindShake(el: HTMLElement | null) { shakeEl = el; }
function shakeLoop(ms: number) {
  const dt = Math.min(0.05, (ms - last) / 1000); last = ms;
  trauma = Math.max(0, trauma - 1.4 * dt);
  phase += dt * 30;
  const s = trauma * trauma;
  if (shakeEl) shakeEl.style.transform = s > 0 ? `translate(${(14 * s * Math.sin(phase * 1.7)).toFixed(2)}px, ${(9 * s * Math.sin(phase * 2.3)).toFixed(2)}px) rotate(${(0.6 * s * Math.sin(phase * 1.1)).toFixed(3)}deg)` : '';
  raf = trauma > 0 ? requestAnimationFrame(shakeLoop) : 0;
}
export function shake(amount: number) {
  if (!settings.shake || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  trauma = Math.min(1, trauma + amount);
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(shakeLoop); }
}

// ---- sound: tiny synth, no assets
let ac: AudioContext | null = null;
function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.05, at = 0, slide?: number) {
  if (!settings.sound) return;
  try {
    ac ??= new AudioContext();
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch { /* audio unavailable */ }
}

export const sound = {
  key: () => tone(1800, 0.015, 'square', 0.012),
  launch: () => { tone(220, 0.25, 'sawtooth', 0.03, 0, 880); },
  ping: (open: boolean) => tone(open ? 1320 : 360, open ? 0.12 : 0.05, open ? 'sine' : 'triangle', open ? 0.04 : 0.018),
  done: () => { tone(660, 0.1, 'triangle', 0.04); tone(990, 0.14, 'triangle', 0.04, 0.08); },
  solve: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.045, i * 0.07)); },
  badge: () => { [784, 1175, 1568].forEach((f, i) => tone(f, 0.22, 'sine', 0.05, i * 0.09)); },
  fail: () => tone(140, 0.25, 'sawtooth', 0.04, 0, 70),
  mission: () => { [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.35, 'triangle', 0.05, i * 0.08)); },
};

// ---- tiers: small, medium, large (see the game-feel skill)
const centre = (el: Element) => { const b = el.getBoundingClientRect(); return { x: b.left + scrollX + b.width / 2, y: b.top + scrollY + b.height / 2 }; };
const on = () => settings.effects ? theme() : undefined;

/** An open port lit up on the radar (page coordinates). */
export function portOpen(x: number, y: number, first: boolean) {
  sound.ping(true);
  const f = on(); if (!f) return;
  f.ring(x, y, { rx: 26, ry: 26, life: 0.4, w: 3 });
  f.ticks(x, y, { n: 3, r: 14 });
  if (first) { f.burst(x, y, { r: 38, spikes: 11 }); shake(0.25); }
}

/** A scan finished; `found` = open ports. */
export function scanDone(el: Element, found: number) {
  sound.done();
  const f = on(); if (!f || !found) return;
  const { x, y } = centre(el);
  f.lines(x, y, { n: 9, dir: Math.PI, len: 70, spread: 60 });
}

/** An objective completed. */
export function solved(el: Element) {
  sound.solve();
  const f = on(); if (!f) return;
  const { x, y } = centre(el);
  f.burst(x, y, { r: 46, spikes: 13 });
  f.sfx('kachi', x + 40, y - 34, { size: 70 });
  f.kira(x - 60, y - 10, { r: 11 });
  shake(0.35);
}

export function badge(el: Element) {
  sound.badge();
  const f = on(); if (!f) return;
  const { x, y } = centre(el);
  f.shards(x, y, { n: 10, speed: 230 });
  f.sfx('pon', x, y - 50, { size: 64 });
}

export function failed(el: Element) {
  sound.fail();
  const f = on(); if (!f) return;
  const { x, y } = centre(el);
  f.wob(x, y, { r: 20 });
  shake(0.18);
}

export function launch(el: Element) {
  sound.launch();
  const f = on(); if (!f) return;
  const { x, y } = centre(el);
  f.puff(x, y, { n: 4, size: 10, vy: -12 });
}

export function missionComplete(el: Element) {
  sound.mission();
  const f = on();
  shake(0.85);
  if (!f) return;
  // Land on the card's top-right corner so the title underneath stays readable.
  const b = el.getBoundingClientRect();
  const x = b.right + scrollX - 30, y = b.top + scrollY + 10;
  f.burst(x, y, { r: 110, spikes: 17, life: 0.5 });
  f.sfx('don', x + 40, y - 70, { size: 170, rot: -0.12 });
  f.shards(x, y, { n: 16, speed: 320, size: 7, arc: Math.PI * 2 });
  f.slash(b.left + scrollX + 40, b.bottom + scrollY + 10, { len: 260, ang: -0.6, thick: 22 });
}

/** Suricata raised alerts on the student's scan. */
export function alertFired(el: Element, count: number) {
  sound.fail();
  const f = on() as (ReturnType<typeof on> & { word?: (text: string, x: number, y: number, o?: { size?: number; rot?: number }) => void }) | undefined;
  shake(count > 50 ? 0.5 : 0.3);
  if (!f) return;
  const b = el.getBoundingClientRect();
  const x = b.left + scrollX + b.width * 0.42, y = b.top + scrollY + b.height / 2;
  f.burst(x, y, { r: 70, spikes: 15 });
  f.word?.(document.documentElement.lang === 'el' ? 'ΣΥΝΑΓΕΡΜΟΣ!' : 'ALERT!', x + 40, y - 80, { size: 150, rot: -0.1 });
}

/** A heavy scan starting: -p-, -A, slow timing. */
export function rumble(el: Element) {
  const f = on(); if (!f) return;
  const { x, y } = centre(el);
  f.sfx('gogo', x, y, { size: 90, rot: 0.08 });
  shake(0.3);
}

/** A short stamped word (English or Greek lettering) over an element: profile saved, message sent. */
export function stamp(el: Element, en: string, el_: string) {
  sound.badge();
  const f = on() as (ReturnType<typeof on> & { word?: (text: string, x: number, y: number, o?: { size?: number; rot?: number }) => void }) | undefined;
  if (!f) return;
  const { x, y } = centre(el);
  f.kira(x - 40, y - 6, { r: 10 });
  f.ticks?.(x, y, { n: 5, r: 26 });
  f.word?.(document.documentElement.lang === 'el' ? el_ : en, x + 30, y - 50, { size: 110, rot: -0.1 });
}
