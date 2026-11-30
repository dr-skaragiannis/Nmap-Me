// Run one shell line and build the RunCtx objectives check, blue fields included.
// The UI and the tests use the same helper, so they judge commands identically.
import { exec, type Shell, type ShellOut } from '../nmap/shell';
import type { ScanResult } from '../nmap/scan';
import type { RunCtx } from '../game/types';
import { parseRules } from './suricata';

/** Stands in for the scan when a command was not nmap (cat, jq, iptables...). */
export const EMPTY_SCAN: ScanResult = { ok: false, error: '', hosts: [], addresses: 0, upCount: 0, seconds: 0, text: '', files: {}, events: [] };

/** The context for an already-executed shell output. */
export function blueCtx(sh: Shell, line: string, out: ShellOut, live = false): RunCtx {
  return {
    line,
    scan: out.scan ?? EMPTY_SCAN,
    live,
    blue: { rules: parseRules(sh.rules).rules, alerts: out.alerts ?? [], packets: out.packets ?? [], defense: { ...sh.defense, blocked: [...sh.defense.blocked] }, shellText: out.text },
  };
}

/** Execute a line and return the output with its context. */
export function runBlue(sh: Shell, line: string): { out: ShellOut; ctx: RunCtx } {
  const out = exec(sh, line);
  return { out, ctx: blueCtx(sh, line, out) };
}
