// NmapLab lettering for Sakuga VFX: English and Greek sound-effect words in
// place of the Japanese ones. Load after sakuga-core.js and before any sakuga
// component, because components take `sfx` from window.SakugaFX when they load.
// Same rules as the core's lettering: lands a size too big on a spring, wobbles
// while it stays, leaves by shrinking (never fades); a fill, a hard shadow and
// an outline.
(() => {
  'use strict';
  const fx = window.SakugaFX;
  if (!fx || fx.lettering) return;

  // The core's six words, by meaning: impact, click, swish, pop, skid, rumble.
  const WORDS = {
    don: ['BOOM!', 'ΜΠΑΜ!'],
    kachi: ['CLICK!', 'ΚΛΙΚ!'],
    shu: ['WHOOSH', 'ΦΣΣΤ!'],
    pon: ['POP!', 'ΠΟΠ!'],
    zuza: ['SKRRT!', 'ΣΚΡΙΤΣ!'],
    gogo: ['RUMBLE…', 'ΓΚΡΡΡ…'],
  };
  const lang = () => (document.documentElement.lang === 'el' ? 1 : 0);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const inn = (t) => t * t * t;
  const H = 120; // baked glyph height in px; scaled at draw time
  const baked = new Map();

  function bake(text, col, edge, shade, dots) {
    const key = [text, col, edge, shade, dots].join('|');
    let c = baked.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    const x = c.getContext('2d');
    const font = `700 ${H}px Play, "Segoe UI", system-ui, sans-serif`;
    x.font = font;
    const w = Math.ceil(x.measureText(text).width);
    const pad = 34, skew = 0.22;
    c.width = w + pad * 2 + Math.ceil(H * skew);
    c.height = H + pad * 2;
    x.font = font;
    x.textBaseline = 'alphabetic';
    x.lineJoin = 'round';
    // slant like hand lettering
    x.setTransform(1, 0, -skew, 1, pad + H * skew, pad + H * 0.86);
    // hard shadow (second tone), then the outline, then the fill
    x.fillStyle = shade; x.strokeStyle = shade; x.lineWidth = H * 0.2;
    x.strokeText(text, 7, 7); x.fillText(text, 7, 7);
    x.strokeStyle = edge; x.lineWidth = H * 0.2; x.strokeText(text, 0, 0);
    if (dots) {
      const t = document.createElement('canvas'); t.width = 14; t.height = 14;
      const y = t.getContext('2d'); y.fillStyle = '#fff'; y.fillRect(0, 0, 14, 14);
      y.fillStyle = edge; y.beginPath(); y.arc(7, 7, 3.4, 0, Math.PI * 2); y.fill();
      x.fillStyle = x.createPattern(t, 'repeat');
    } else x.fillStyle = col;
    x.fillText(text, 0, 0);
    if (document.fonts && !document.fonts.check(font)) return c; // don't cache a fallback-font bake
    baked.set(key, c);
    return c;
  }

  /** A word in the page's language. size ≈ drawn width of a 4–5 letter word, like the core's sfx. */
  function word(text, x, y, { size = 64, rot = -0.14, life = 0.95, col, edge, dots } = {}) {
    if (fx.calm) return;
    const P = fx.P;
    const c = bake(text, col || P.sfx[0], edge || P.sfx[1], P.shade, !!dots);
    const k0 = (size * 0.62) / c.height;
    const s = new fx.Spring(0.2, 520, 17); s.to = 1;
    let lastT = 0;
    const h = fx.persist((_, t) => {
      if (t >= life) { h.dead = true; return; }
      const k = t / life;
      const sc = s.step(t - lastT) * (1 - inn(clamp((k - 0.86) / 0.14))) * k0; lastT = t;
      const g = fx.g;
      g.translate(x + Math.sin(t * 31) * 0.8, y + Math.cos(t * 27) * 0.8);
      g.rotate(rot + Math.sin(t * 6) * 0.03);
      g.drawImage(c, (-c.width / 2) * sc, (-c.height / 2) * sc, c.width * sc, c.height * sc);
    });
  }

  // Every caller of sfx (our code and the sakuga components) now gets English or Greek.
  fx.sfx = (name, x, y, o) => word((WORDS[name] || [String(name), String(name)])[lang()], x, y, o);
  fx.word = word;
  fx.lettering = true;
})();
