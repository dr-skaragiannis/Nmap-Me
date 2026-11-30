// Badge emblems, one style per badge chosen to fit what it rewards:
// gothic (scroll, tomes), Halloween (ghost, crowned skull), fantasy (eye,
// spellbook, skeleton key) and cyberpunk (dish, fingerprint, circuit bolt).
// Line art in currentColor with one accent fill, so both themes can colour them.
import type { ReactNode } from 'react';

const A = 'var(--badge-accent)';

const ART: Record<string, ReactNode> = {
  // Gothic: a sealed scroll of the rules of engagement.
  scope: (
    <>
      <path d="M13 12h20a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H15a4 4 0 0 1-4-4" />
      <path d="M13 12a4 4 0 0 0-4 4v3h8v-3a4 4 0 0 0-4-4z" />
      <path d="M20 20h11M20 25h11M20 30h6" />
      <circle cx="31" cy="35" r="5" fill={A} />
      <path d="M29 35l1.5 1.5L33 34" stroke="var(--deck)" />
    </>
  ),
  // Cyberpunk: a dish catching its first reply.
  'first-contact': (
    <>
      <path d="M12 33a13 13 0 0 0 18-18z" fill={A} fillOpacity=".25" />
      <path d="M12 33a13 13 0 0 0 18-18z" />
      <path d="M21 24l6-6M18 38h10M23 30v8" />
      <path d="M31 11a7 7 0 0 1 6 6M32 6a12 12 0 0 1 10 10" />
      <circle cx="27" cy="18" r="2" fill={A} />
    </>
  ),
  // Halloween: a crowned skull, because root is king.
  root: (
    <>
      <path d="M14 14l4 4 6-7 6 7 4-4v6H14z" fill={A} />
      <path d="M14 24a10 10 0 0 1 20 0v6l-3 2v4H17v-4l-3-2z" />
      <circle cx="20" cy="26" r="2.6" fill="currentColor" />
      <circle cx="28" cy="26" r="2.6" fill="currentColor" />
      <path d="M24 29l-1.5 3h3zM21 36v-2M24 36v-2M27 36v-2" />
    </>
  ),
  // Fantasy: the all-seeing eye over every one of the 65,535 ports.
  'full-spectrum': (
    <>
      <path d="M24 7l17 30H7z" />
      <path d="M13 28c6-7 16-7 22 0-6 7-16 7-22 0z" />
      <circle cx="24" cy="28" r="3.4" fill={A} />
      <path d="M24 3v-1M36 9l1-1M12 9l-1-1M44 22h1M3 22h1" />
    </>
  ),
  // Halloween: the host that would not answer.
  'ghost-host': (
    <>
      <path d="M13 40V22a11 11 0 0 1 22 0v18l-3.7-3-3.6 3-3.7-3-3.7 3-3.6-3z" fill={A} fillOpacity=".25" />
      <path d="M13 40V22a11 11 0 0 1 22 0v18l-3.7-3-3.6 3-3.7-3-3.7 3-3.6-3z" />
      <ellipse cx="20" cy="23" rx="2" ry="3" fill="currentColor" />
      <ellipse cx="28" cy="23" rx="2" ry="3" fill="currentColor" />
      <path d="M21 31q3 2 6 0" />
    </>
  ),
  // Cyberpunk: a fingerprint inside a scanner hexagon.
  fingerprint: (
    <>
      <path d="M24 4l17 10v20L24 44 7 34V14z" />
      <path d="M17 30c-1-7 2-12 7-12s8 4 7 10" />
      <path d="M20 33c-1-6 0-11 4-11s5 4 4 9" />
      <path d="M24 26c0 4 0 7-2 10M28 31c0 2-1 4-2 6" />
      <path d="M14 25a11 11 0 0 1 20-3" stroke={A} />
    </>
  ),
  // Fantasy: an open spellbook; NSE scripts are its spells.
  scripter: (
    <>
      <path d="M24 15c-4-3-10-4-16-3v24c6-1 12 0 16 3 4-3 10-4 16-3V12c-6-1-12 0-16 3z" />
      <path d="M24 15v24" />
      <path d="M12 19h7M12 24h7M12 29h5" />
      <path d="M31 17l3 5-3 5-3-5z" fill={A} />
      <path d="M31 6v4M26 8l2 3M36 8l-2 3" stroke={A} />
    </>
  ),
  // Gothic: a stack of tomes by candlelight (saved in every format).
  archivist: (
    <>
      <rect x="8" y="33" width="24" height="6" rx="1" />
      <rect x="10" y="27" width="22" height="6" rx="1" />
      <rect x="9" y="21" width="20" height="6" rx="1" fill={A} fillOpacity=".3" />
      <path d="M38 39V27h4v12zM40 27v-3" />
      <path d="M40 23c-2-2-1-5 0-7 1 2 2 5 0 7z" fill={A} />
    </>
  ),
  // Fantasy: the skeleton key that opened the vault.
  flag: (
    <>
      <circle cx="15" cy="15" r="7" />
      <circle cx="15" cy="15" r="2.5" fill={A} />
      <path d="M20 20l18 18M31 31l4-4M35 35l4-4" />
      <path d="M9 9l-2-2M21 9l2-2" />
    </>
  ),
  // Cyberpunk: a bolt down a circuit trace, real packets on the wire.
  live: (
    <>
      <path d="M27 5L13 27h10l-3 16 15-23H25z" fill={A} fillOpacity=".35" />
      <path d="M27 5L13 27h10l-3 16 15-23H25z" />
      <path d="M6 14h5l3 3M42 34h-5l-3-3" />
      <circle cx="5" cy="14" r="1.5" fill="currentColor" />
      <circle cx="43" cy="34" r="1.5" fill="currentColor" />
    </>
  ),
};

export function BadgeIcon({ id, size = 40 }: { id: string; size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ART[id]}
    </svg>
  );
}
