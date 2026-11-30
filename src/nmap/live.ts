// Live mode: the desktop app can run the real nmap against scanme.nmap.org.
// The Rust side validates every argument; this file only talks to it.
import type { Opts } from './parse';

const tauri = () => (globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== undefined;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/** The installed nmap's version line, or null (browser build, or nmap not installed). */
export async function liveVersion(): Promise<string | null> {
  if (!tauri()) return null;
  try { return (await invoke<string | null>('nmap_version')) ?? null; } catch { return null; }
}

/** Only scans of scanme.nmap.org go live; the training range exists only in the simulator. */
export const liveEligible = (o: Opts | undefined) =>
  !!o && o.targets.length === 1 && ['scanme.nmap.org', '45.33.32.156'].includes(o.targets[0].toLowerCase()) && !o.out.N && !o.out.G && !o.out.X;

export async function runLive(argv: string[]): Promise<string> {
  return invoke<string>('run_live_nmap', { args: argv });
}
