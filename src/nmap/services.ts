// A slice of nmap-services: registered names and how common each port is.
// Rank 1 is the most frequently open port. Only the ranks the lab needs are
// listed; any other port counts as outside the top 1000.
import type { Proto } from './hosts';

const TCP_TOP = [
  80, 23, 443, 21, 22, 25, 3389, 110, 445, 139, 143, 53, 135, 3306, 8080, 1723, 111, 995, 993, 5900,
  1025, 587, 8888, 199, 1720, 465, 548, 113, 81, 6001, 10000, 514, 5060, 179, 1026, 2000, 8443, 8000, 32768, 554,
  26, 1433, 49152, 2001, 515, 8008, 49154, 1027, 5666, 646, 5000, 5631, 631, 49153, 8081, 2049, 88, 79, 5800, 106,
  2121, 1110, 49155, 6000, 513, 990, 5357, 427, 49156, 543, 544, 5101, 144, 7, 389,
];
const UDP_TOP = [631, 161, 137, 123, 138, 1434, 445, 135, 67, 53, 139, 500, 68, 520, 1900, 4500, 514, 49152, 162, 69];

/** Ranks past the explicit lists, for ports the lab's hosts use. */
const TCP_EXTRA: Record<number, number> = { 9100: 160, 5432: 310, 9929: 610, 31337: 940 };

export const TOP_DEFAULT = 1000;
/** -F scans the 100 most common ports. */
export const TOP_FAST = 100;

export function rank(port: number, proto: Proto): number {
  const list = proto === 'tcp' ? TCP_TOP : UDP_TOP;
  const i = list.indexOf(port);
  if (i >= 0) return i + 1;
  if (proto === 'tcp' && TCP_EXTRA[port]) return TCP_EXTRA[port];
  return Infinity;
}

const NAMES: Record<string, string> = {
  'tcp:7': 'echo', 'tcp:21': 'ftp', 'tcp:22': 'ssh', 'tcp:23': 'telnet', 'tcp:25': 'smtp', 'tcp:53': 'domain',
  'tcp:79': 'finger', 'tcp:80': 'http', 'tcp:81': 'hosts2-ns', 'tcp:88': 'kerberos-sec', 'tcp:110': 'pop3',
  'tcp:111': 'rpcbind', 'tcp:113': 'ident', 'tcp:135': 'msrpc', 'tcp:139': 'netbios-ssn', 'tcp:143': 'imap',
  'tcp:179': 'bgp', 'tcp:199': 'smux', 'tcp:389': 'ldap', 'tcp:443': 'https', 'tcp:445': 'microsoft-ds',
  'tcp:465': 'smtps', 'tcp:514': 'shell', 'tcp:548': 'afp', 'tcp:554': 'rtsp', 'tcp:587': 'submission',
  'tcp:631': 'ipp', 'tcp:993': 'imaps', 'tcp:995': 'pop3s', 'tcp:1433': 'ms-sql-s', 'tcp:1723': 'pptp',
  'tcp:3306': 'mysql', 'tcp:3389': 'ms-wbt-server', 'tcp:5432': 'postgresql', 'tcp:5900': 'vnc',
  'tcp:8000': 'http-alt', 'tcp:8080': 'http-proxy', 'tcp:8443': 'https-alt', 'tcp:9100': 'jetdirect',
  'tcp:9929': 'nping-echo', 'tcp:31337': 'Elite',
  'udp:53': 'domain', 'udp:67': 'dhcps', 'udp:68': 'dhcpc', 'udp:69': 'tftp', 'udp:123': 'ntp', 'udp:135': 'msrpc',
  'udp:137': 'netbios-ns', 'udp:138': 'netbios-dgm', 'udp:139': 'netbios-ssn', 'udp:161': 'snmp', 'udp:162': 'snmptrap',
  'udp:445': 'microsoft-ds', 'udp:500': 'isakmp', 'udp:514': 'syslog', 'udp:520': 'route', 'udp:631': 'ipp',
  'udp:1434': 'ms-sql-m', 'udp:1900': 'upnp', 'udp:4500': 'nat-t-ike',
};

export const serviceName = (port: number, proto: Proto) => NAMES[`${proto}:${port}`] ?? 'unknown';

/** The N most common ports as explicit numbers, when the list above is long enough. */
export function topList(n: number, proto: Proto): number[] | undefined {
  const list = proto === 'tcp' ? TCP_TOP : UDP_TOP;
  return n <= list.length ? list.slice(0, n) : undefined;
}
