// Operator avatars drawn as SVG: six themes, six variants each, details seeded by the callsign.
// No image files, so they work offline, in the static edition and on the server.
import { useId } from 'react';
import type { AvatarTheme } from '../game/profile';

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** [background top, background bottom, main, accent] per theme and variant. */
const PAL: Record<AvatarTheme, [string, string, string, string][]> = {
  cyberpunk: [['#ff2a6d', '#1a0b3b', '#05d9e8', '#f9f871'], ['#7b2ff7', '#0b0f2e', '#00f5d4', '#ff4ecd'], ['#00b4d8', '#10002b', '#ff006e', '#fee440'], ['#f72585', '#03071e', '#4cc9f0', '#b5179e'], ['#ffbe0b', '#240046', '#3a86ff', '#ff006e'], ['#06d6a0', '#1b1b3a', '#ef476f', '#ffd166']],
  fantasy: [['#5b3cc4', '#1b1035', '#ffd166', '#a3f7bf'], ['#2d6a4f', '#081c15', '#d8f3dc', '#ffb703'], ['#9d4edd', '#240046', '#e0aaff', '#ffd60a'], ['#1d3557', '#0b132b', '#a8dadc', '#e9c46a'], ['#bc6c25', '#283618', '#fefae0', '#dda15e'], ['#3a0ca3', '#10002b', '#4cc9f0', '#f72585']],
  gothic: [['#3d0008', '#0a0002', '#e9e3e6', '#b0003a'], ['#2b2d42', '#08090f', '#edf2f4', '#d90429'], ['#1b0f2b', '#050208', '#d6ccc2', '#6a0dad'], ['#430d0d', '#100303', '#f1e4e8', '#8d0801'], ['#1f1f1f', '#000000', '#cfcfcf', '#7f1734'], ['#14213d', '#000000', '#e5e5e5', '#9b2226']],
  halloween: [['#ff7518', '#2b0f00', '#ff9a3c', '#3d1a00'], ['#6a0dad', '#14001f', '#ff7518', '#7cff4f'], ['#1f1f1f', '#000000', '#f2f2f2', '#ff7518'], ['#ff8c00', '#1a0a00', '#ffb347', '#2a1100'], ['#3b0a57', '#0d0014', '#b8f35c', '#ff6f00'], ['#2f4f2f', '#081108', '#ff7518', '#ffe066']],
  hacker: [['#003b00', '#000000', '#00ff41', '#008f11'], ['#002b36', '#000000', '#2aa198', '#b58900'], ['#0d0d0d', '#000000', '#39ff14', '#1f7a1f'], ['#001a1a', '#000000', '#00e5ff', '#00838f'], ['#1a0000', '#000000', '#ff3131', '#8b0000'], ['#111111', '#000000', '#f5f5f5', '#00ff41']],
  retro: [['#5c94fc', '#2038ec', '#fc9838', '#d82800'], ['#00a800', '#005800', '#fcfcfc', '#f83800'], ['#e45c10', '#881400', '#fcbcb0', '#fcfc00'], ['#6844fc', '#2800bc', '#a4e4fc', '#fc74b4'], ['#000000', '#202020', '#f8b800', '#00a8f8'], ['#fc7460', '#a81000', '#fcd8a8', '#0058f8']],
};

export function Avatar({ theme, variant, seed, size = 64, title }: { theme: AvatarTheme; variant: number; seed: string; size?: number; title?: string }) {
  const uid = useId().replace(/:/g, '');
  const pal = PAL[theme] ?? PAL.cyberpunk;
  const [top, bottom, main, acc] = pal[((variant % pal.length) + pal.length) % pal.length];
  const h = hash(`${seed}:${theme}:${variant}`);
  const bit = (i: number) => (h >>> i) & 1;
  const bg = `bg${uid}`, glow = `gl${uid}`, clip = `cl${uid}`;
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={title ?? seed}>
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="1" stopColor={bottom} /></linearGradient>
        <filter id={glow} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <clipPath id={clip}><rect x="1" y="1" width="62" height="62" rx="14" /></clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="64" height="64" fill={`url(#${bg})`} />
        {theme === 'cyberpunk' && <Cyber main={main} acc={acc} glow={glow} h={h} bit={bit} />}
        {theme === 'fantasy' && <Fantasy main={main} acc={acc} glow={glow} h={h} bit={bit} />}
        {theme === 'gothic' && <Gothic main={main} acc={acc} glow={glow} h={h} bit={bit} />}
        {theme === 'halloween' && <Pumpkin main={main} acc={acc} glow={glow} h={h} bit={bit} variant={variant} />}
        {theme === 'hacker' && <Hacker main={main} acc={acc} glow={glow} h={h} bit={bit} />}
        {theme === 'retro' && <Pixel main={main} acc={acc} h={h} />}
      </g>
      <rect x="1" y="1" width="62" height="62" rx="14" fill="none" stroke={acc} strokeOpacity="0.85" strokeWidth="2" />
    </svg>
  );
}

type P = { main: string; acc: string; glow: string; h: number; bit: (i: number) => number };

function Cyber({ main, acc, glow, h, bit }: P) {
  const lines = Array.from({ length: 6 }, (_, i) => 8 + i * 9);
  return (
    <>
      {lines.map((y, i) => <line key={i} x1="0" y1={y} x2="64" y2={y} stroke={main} strokeOpacity="0.12" />)}
      <path d="M10 64 C12 46 20 40 32 40 C44 40 52 46 54 64 Z" fill="#0a0a1a" stroke={main} strokeWidth="1.2" />
      <path d="M18 30 C18 16 24 10 32 10 C40 10 46 16 46 30 C46 40 40 46 32 46 C24 46 18 40 18 30 Z" fill="#141432" stroke={main} strokeWidth="1.2" />
      {/* mohawk or crest */}
      {bit(1) ? <path d="M28 12 L32 0 L36 12 Z" fill={acc} filter={`url(#${glow})`} /> : <path d="M20 16 Q32 2 44 16" fill="none" stroke={acc} strokeWidth="3" filter={`url(#${glow})`} />}
      {/* visor */}
      <rect x="17" y={bit(2) ? 24 : 26} width="30" height="8" rx="4" fill={main} filter={`url(#${glow})`} />
      <rect x="20" y={bit(2) ? 26 : 28} width={8 + (h % 14)} height="2" rx="1" fill="#ffffff" opacity="0.8" />
      {/* circuit cheek */}
      <path d={`M${bit(3) ? 40 : 22} 36 l4 4 h6`} fill="none" stroke={acc} strokeWidth="1.4" />
      <circle cx={bit(3) ? 50 : 32} cy="40" r="1.6" fill={acc} />
      <path d="M26 41 h12" stroke={main} strokeOpacity="0.7" strokeWidth="1.5" />
    </>
  );
}

function Fantasy({ main, acc, glow, h, bit }: P) {
  const stars = Array.from({ length: 5 }, (_, i) => [((h >>> (i * 5)) % 56) + 4, ((h >>> (i * 3 + 2)) % 20) + 4] as const);
  return (
    <>
      {stars.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 2 ? 0.8 : 1.3} fill="#fff" opacity="0.8" />)}
      <path d="M8 64 C10 50 20 44 32 44 C44 44 54 50 56 64 Z" fill={acc} opacity="0.85" />
      <circle cx="32" cy="36" r="11" fill="#f4d7b5" />
      {bit(1)
        ? <><path d="M21 36 L13 30 L22 33 Z" fill="#f4d7b5" /><path d="M43 36 L51 30 L42 33 Z" fill="#f4d7b5" /></>
        : <path d="M21 40 Q32 56 43 40 Q38 50 32 50 Q26 50 21 40 Z" fill="#e8e8e8" />}
      {/* wizard hat */}
      <path d={`M14 29 L${bit(2) ? 40 : 34} 2 L50 29 Z`} fill={main === '#fefae0' ? '#606c38' : '#2c1a5c'} stroke={main} strokeWidth="1.2" />
      <rect x="12" y="27" width="40" height="5" rx="2.5" fill={main} />
      <path d="M30 14 l2 -4 l2 4 l4 1 l-3 3 l1 4 l-4 -2 l-4 2 l1 -4 l-3 -3 Z" fill={acc} filter={`url(#${glow})`} transform="scale(0.8) translate(10 6)" />
      <circle cx="28" cy="37" r="1.5" fill="#2b2b2b" /><circle cx="36" cy="37" r="1.5" fill="#2b2b2b" />
      <path d="M29 42 Q32 44 35 42" fill="none" stroke="#8a4b3c" strokeWidth="1.2" />
    </>
  );
}

function Gothic({ main, acc, glow, bit }: P) {
  return (
    <>
      {bit(1) ? <circle cx="48" cy="14" r="8" fill={main} opacity="0.85" /> : <path d="M44 8 a8 8 0 1 0 8 12 a6 6 0 1 1 -8 -12 Z" fill={main} opacity="0.9" />}
      {/* bat-wing collar */}
      <path d="M4 64 L10 46 L18 52 L24 44 L32 50 L40 44 L46 52 L54 46 L60 64 Z" fill="#0b0b0b" stroke={acc} strokeWidth="1" />
      <path d="M22 30 C22 18 26 14 32 14 C38 14 42 18 42 30 C42 40 38 46 32 46 C26 46 22 40 22 30 Z" fill={main} />
      {/* hair */}
      <path d={bit(2) ? 'M20 32 C18 12 46 8 44 32 C42 22 36 18 32 18 C28 18 22 22 20 32 Z' : 'M19 40 C16 10 48 10 45 40 L42 26 C38 20 26 20 22 26 Z'} fill="#120a12" />
      <path d="M26 31 l4 1 M38 31 l-4 1" stroke="#1a1a1a" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="28" cy="33" r="1.4" fill={acc} filter={`url(#${glow})`} /><circle cx="36" cy="33" r="1.4" fill={acc} filter={`url(#${glow})`} />
      <path d="M29 40 Q32 42 35 40" fill="none" stroke={acc} strokeWidth="1.6" />
      {bit(3) ? <path d="M31 48 h2 v3 h3 v2 h-3 v6 h-2 v-6 h-3 v-2 h3 Z" fill={acc} /> : <circle cx="32" cy="52" r="2.5" fill={acc} />}
    </>
  );
}

function Pumpkin({ main, acc, glow, bit, variant }: P & { variant: number }) {
  // Variants 2 and 4 are a ghost and a witch's cat; the rest are carved pumpkins.
  if (variant % 6 === 2) return (
    <>
      <path d="M16 60 V30 C16 16 24 10 32 10 C40 10 48 16 48 30 V60 l-5 -5 l-5 5 l-6 -5 l-6 5 l-5 -5 Z" fill={main} opacity="0.95" />
      <ellipse cx="26" cy="30" rx="3" ry="4.5" fill="#111" /><ellipse cx="38" cy="30" rx="3" ry="4.5" fill="#111" />
      <ellipse cx="32" cy="41" rx="3.5" ry={bit(1) ? 4 : 2.5} fill="#111" />
      <circle cx="12" cy="14" r="3" fill={acc} filter={`url(#${glow})`} />
    </>
  );
  if (variant % 6 === 4) return (
    <>
      <circle cx="50" cy="12" r="7" fill={main} opacity="0.9" />
      <path d="M14 64 C14 48 20 40 32 40 C44 40 50 48 50 64 Z" fill="#0d0d0d" />
      <path d="M18 22 L22 8 L28 18 H36 L42 8 L46 22 C48 30 44 40 32 40 C20 40 16 30 18 22 Z" fill="#0d0d0d" />
      <ellipse cx="26" cy="27" rx="3.4" ry="2.6" fill={main} filter={`url(#${glow})`} /><ellipse cx="38" cy="27" rx="3.4" ry="2.6" fill={main} filter={`url(#${glow})`} />
      <rect x="25.4" y="25" width="1.2" height="4" fill="#000" /><rect x="37.4" y="25" width="1.2" height="4" fill="#000" />
      <path d="M30 33 l2 2 l2 -2" fill="none" stroke={acc} strokeWidth="1.2" />
    </>
  );
  return (
    <>
      <path d="M31 14 C30 8 34 6 36 6" fill="none" stroke="#3f6b1f" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="22" cy="36" rx="12" ry="18" fill={main} />
      <ellipse cx="42" cy="36" rx="12" ry="18" fill={main} />
      <ellipse cx="32" cy="36" rx="12" ry="19" fill={main} stroke={acc} strokeOpacity="0.4" />
      <g fill="#ffde59" filter={`url(#${glow})`}>
        {bit(1) ? <><path d="M20 30 l6 -6 l6 6 Z" /><path d="M32 30 l6 -6 l6 6 Z" /></> : <><circle cx="24" cy="29" r="4" /><circle cx="40" cy="29" r="4" /></>}
        <path d="M30 34 l2 3 l2 -3 Z" />
        <path d={bit(2) ? 'M18 40 Q32 54 46 40 L42 42 L39 39 L36 43 L32 39 L28 43 L25 39 L22 42 Z' : 'M20 42 h24 l-3 6 h-18 Z'} />
      </g>
    </>
  );
}

function Hacker({ main, acc, glow, h }: P) {
  const cols = Array.from({ length: 8 }, (_, i) => i);
  return (
    <>
      {cols.map((c) => Array.from({ length: 7 }, (_, r) => {
        const v = (h >>> ((c * 7 + r) % 29)) & 3;
        return v ? <text key={`${c}-${r}`} x={c * 8 + 2} y={r * 9 + 8} fontSize="7" fontFamily="monospace" fill={v === 3 ? main : acc} opacity={v === 3 ? 0.9 : 0.45}>{v === 1 ? '0' : v === 2 ? '1' : '>'}</text> : null;
      }))}
      {/* hood */}
      <path d="M8 64 C8 40 14 12 32 10 C50 12 56 40 56 64 Z" fill="#050505" stroke={main} strokeOpacity="0.6" />
      <path d="M20 34 C20 22 25 18 32 18 C39 18 44 22 44 34 C44 44 39 50 32 50 C25 50 20 44 20 34 Z" fill="#000" />
      <g filter={`url(#${glow})`} fill={main}>
        {(h & 1) ? <><rect x="24" y="30" width="6" height="2.4" /><rect x="34" y="30" width="6" height="2.4" /></> : <><circle cx="27" cy="31" r="2" /><circle cx="37" cy="31" r="2" /></>}
        <text x="32" y="45" fontSize="7" fontFamily="monospace" textAnchor="middle">{['$_', '>_', '#!', '01', '{}', '::'][h % 6]}</text>
      </g>
    </>
  );
}

/** A symmetric 8x8 sprite from the seed, like a cartridge-era character. */
function Pixel({ main, acc, h }: { main: string; acc: string; h: number }) {
  const cells: JSX.Element[] = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
    const on = y === 0 || y === 7 ? ((h >>> (y * 4 + x)) & 3) === 0 : ((h >>> ((y * 4 + x) % 31)) & 1) === 1 || x === 3;
    if (!on) continue;
    const fill = y === 2 && x === 2 ? '#000' : y >= 5 ? acc : main;
    for (const xx of [x, 7 - x]) cells.push(<rect key={`${xx}-${y}`} x={8 + xx * 6} y={8 + y * 6} width="6" height="6" fill={fill} />);
  }
  return (
    <>
      <g opacity="0.25" fill="#fff">{Array.from({ length: 6 }, (_, i) => <rect key={i} x={(h >>> i) % 60} y={(i * 11) % 60} width="2" height="2" />)}</g>
      <g shapeRendering="crispEdges">{cells}</g>
      <rect x="0" y="58" width="64" height="6" fill="#000" opacity="0.35" />
    </>
  );
}
