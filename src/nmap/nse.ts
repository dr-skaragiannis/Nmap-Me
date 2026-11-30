// A small Nmap Scripting Engine: which scripts run on a port, and what they print.
// Script names and categories are the real ones; outputs come from the host models.
import { portTruth, type Host } from './hosts';
import type { Opts } from './parse';
import type { PortResult } from './scan';

interface Script { cats: string[]; ports: (r: PortResult) => boolean }

const http = (r: PortResult) => /http/.test(r.service) || [80, 443, 8080, 8443].includes(r.port);

export const SCRIPTS: Record<string, Script> = {
  'ssh-hostkey': { cats: ['default', 'safe', 'discovery'], ports: (r) => r.service === 'ssh' },
  'http-title': { cats: ['default', 'safe', 'discovery'], ports: http },
  'http-server-header': { cats: ['version'], ports: http },
  'http-robots.txt': { cats: ['default', 'safe', 'discovery'], ports: http },
  'ssl-cert': { cats: ['default', 'safe', 'discovery'], ports: (r) => r.port === 443 || r.service.startsWith('ssl') },
  'mysql-info': { cats: ['default', 'safe', 'discovery'], ports: (r) => r.service === 'mysql' },
  'rdp-ntlm-info': { cats: ['default', 'safe', 'discovery'], ports: (r) => r.port === 3389 },
  'snmp-info': { cats: ['default', 'safe', 'version'], ports: (r) => r.service === 'snmp' },
  banner: { cats: ['discovery', 'safe'], ports: (r) => r.proto === 'tcp' },
  'http-enum': { cats: ['discovery', 'intrusive', 'vuln'], ports: http },
  'ssl-heartbleed': { cats: ['vuln', 'safe'], ports: (r) => r.port === 443 },
};

export const CATEGORIES = ['all', 'default', 'safe', 'discovery', 'version', 'vuln', 'intrusive', 'auth', 'brute', 'exploit', 'malware', 'dos', 'external', 'fuzzer', 'broadcast'];

const matches = (sel: string, name: string) => {
  if (sel === 'all' || sel === name) return true;
  if (SCRIPTS[name].cats.includes(sel)) return true;
  if (sel.includes('*')) return new RegExp(`^${sel.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(name);
  return false;
};

/** An error message when a --script selector names nothing. */
export function scriptError(selectors: string[]): string | undefined {
  for (const s of selectors) {
    if (CATEGORIES.includes(s) || s in SCRIPTS) continue;
    if (s.includes('*') && Object.keys(SCRIPTS).some((n) => matches(s, n))) continue;
    if (s.includes('*')) continue;
    return `NSE: failed to initialize the script engine:\n/usr/share/nmap/nse_main.lua:829: '${s}' did not match a category, filename, or directory\nstack traceback:\n\t[C]: in function 'error'\n\nQUITTING!`;
  }
  return undefined;
}

/** Scripts to run on one open port, with their output. Scripts with nothing to say print nothing. */
export function runScripts(h: Host, r: PortResult, o: Opts): [string, string][] {
  const sel = [...o.scripts, ...(o.sC ? ['default'] : []), ...(o.sV ? ['version'] : [])];
  const svc = portTruth(h, r.port, r.proto).svc;
  const out: [string, string][] = [];
  for (const [name, s] of Object.entries(SCRIPTS)) {
    if (!sel.some((x) => matches(x, name)) || !s.ports(r)) continue;
    const text = name === 'banner' ? svc?.banner : svc?.scripts?.[name];
    if (text) out.push([name, text]);
  }
  return out;
}
