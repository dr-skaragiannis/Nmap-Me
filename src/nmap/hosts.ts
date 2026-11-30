// The hosts NmapLab can scan. scanme.nmap.org is modelled on its documented scan
// result plus what the real host answered on 2026-11-30 (banners, NTP, `ssh-keyscan`); the
// 10.10.10.0/24 "training range" is fictional and exists only in this app.

export type Proto = 'tcp' | 'udp';
/** What the port really is, behind any firewall. */
export type Truth = 'open' | 'closed';
/** What a firewall in front of the port does with unsolicited packets. */
export type Fw = 'allow' | 'drop' | 'reject';

export interface Service {
  port: number;
  proto: Proto;
  state: Truth;
  fw?: Fw;
  /** nmap-services name (shown without -sV). */
  name: string;
  /** -sV results. */
  product?: string;
  version?: string;
  extra?: string;
  /** Service Info: OS. */
  ostype?: string;
  cpe?: string;
  /** -sV names it differently from the port's registered name (e.g. tcpwrapped). */
  vname?: string;
  /** First bytes the service sends; -sV prints them for unrecognised services, `banner` script too. */
  banner?: string;
  /** NSE output per script name. */
  scripts?: Record<string, string>;
}

export interface OsInfo {
  type: string;
  running: string;
  cpe: string;
  details: string;
  family: string;
}

export interface Host {
  ip: string;
  /** Forward / reverse DNS name. */
  name?: string;
  ipv6?: string;
  /** Round-trip time in seconds. */
  rtt: number;
  hops: number;
  /** Initial TTL left when replies reach us. */
  ttl: number;
  /** Answers ICMP echo and timestamp requests. */
  icmp: boolean;
  /** Stateful firewall: unsolicited ACK/FIN/NULL/Xmas packets are dropped even to allowed ports. */
  stateful?: boolean;
  /** TCP stack follows RFC 793 for FIN/NULL/Xmas (closed ports reset, open ones stay silent). Windows does not. */
  rfc793: boolean;
  /** Ports not listed in `services`. */
  tcpDefault: { state: Truth; fw: Fw };
  udpDefault: { state: Truth; fw: Fw };
  /** Linux rate-limits ICMP port unreachable to about one per second, which makes UDP scans slow. */
  icmpRateLimit?: boolean;
  os?: OsInfo;
  services: Service[];
}

const LINUX_CPE = 'cpe:/o:linux:linux_kernel';

export const SCANME: Host = {
  ip: '45.33.32.156',
  name: 'scanme.nmap.org',
  ipv6: '2600:3c01::f03c:91ff:fe18:bb2f',
  rtt: 0.17,
  hops: 14,
  ttl: 51,
  icmp: true,
  rfc793: true,
  icmpRateLimit: true,
  tcpDefault: { state: 'closed', fw: 'allow' },
  udpDefault: { state: 'closed', fw: 'allow' },
  os: {
    type: 'general purpose',
    running: 'Linux 4.X|5.X',
    cpe: 'cpe:/o:linux:linux_kernel:4 cpe:/o:linux:linux_kernel:5',
    details: 'Linux 4.15 - 5.19',
    family: 'Linux',
  },
  services: [
    {
      port: 22, proto: 'tcp', state: 'open', name: 'ssh',
      product: 'OpenSSH', version: '6.6.1p1 Ubuntu 2ubuntu2.13', extra: 'Ubuntu Linux; protocol 2.0',
      ostype: 'Linux', cpe: LINUX_CPE,
      banner: 'SSH-2.0-OpenSSH_6.6.1p1 Ubuntu-2ubuntu2.13',
      scripts: {
        'ssh-hostkey': [
          '',
          '  1024 ac:00:a0:1a:82:ff:cc:55:99:dc:67:2b:34:97:6b:75 (DSA)',
          '  2048 20:3d:2d:44:62:2a:b0:5a:9d:b5:b3:05:14:c2:a6:b2 (RSA)',
          '  256 96:02:bb:5e:57:54:1c:4e:45:2f:56:4c:4a:24:b2:57 (ECDSA)',
          '  256 33:fa:91:0f:e0:e1:7b:1f:6d:05:a2:b0:f1:54:41:56 (ED25519)',
        ].join('\n'),
      },
    },
    {
      port: 80, proto: 'tcp', state: 'open', name: 'http',
      product: 'Apache httpd', version: '2.4.7', extra: '(Ubuntu)',
      scripts: {
        'http-title': 'Go ahead and ScanMe!',
        'http-server-header': 'Apache/2.4.7 (Ubuntu)',
      },
    },
    { port: 9929, proto: 'tcp', state: 'open', name: 'nping-echo', product: 'Nping echo' },
    // Documented scanme result (book "Nmap stin praxi", nmap.org): open, and -sV says tcpwrapped.
    { port: 31337, proto: 'tcp', state: 'open', name: 'Elite', vname: 'tcpwrapped' },
    { port: 123, proto: 'udp', state: 'open', name: 'ntp', product: 'NTP', version: 'v4', extra: 'secondary server' },
  ],
};

const range = (last: number) => `10.10.10.${last}`;

export const RANGE: Host[] = [
  {
    ip: range(1), name: 'gw.range.lab', rtt: 0.0011, hops: 1, ttl: 64, icmp: true, rfc793: true,
    tcpDefault: { state: 'closed', fw: 'drop' }, udpDefault: { state: 'closed', fw: 'drop' },
    os: { type: 'general purpose', running: 'Linux 5.X', cpe: 'cpe:/o:linux:linux_kernel:5', details: 'Linux 5.0 - 5.14', family: 'Linux' },
    services: [
      { port: 53, proto: 'tcp', state: 'open', fw: 'allow', name: 'domain', product: 'dnsmasq', version: '2.85' },
      { port: 80, proto: 'tcp', state: 'open', fw: 'allow', name: 'http', product: 'lighttpd', version: '1.4.59', scripts: { 'http-title': 'Range Gateway', 'http-server-header': 'lighttpd/1.4.59' } },
      { port: 443, proto: 'tcp', state: 'closed', fw: 'allow', name: 'https' },
      { port: 53, proto: 'udp', state: 'open', fw: 'allow', name: 'domain', product: 'dnsmasq', version: '2.85' },
    ],
  },
  {
    ip: range(10), name: 'web01.range.lab', rtt: 0.0018, hops: 2, ttl: 63, icmp: true, rfc793: true,
    tcpDefault: { state: 'closed', fw: 'allow' }, udpDefault: { state: 'closed', fw: 'allow' }, icmpRateLimit: true,
    os: { type: 'general purpose', running: 'Linux 5.X', cpe: 'cpe:/o:linux:linux_kernel:5', details: 'Linux 5.4 - 5.15', family: 'Linux' },
    services: [
      { port: 22, proto: 'tcp', state: 'open', name: 'ssh', product: 'OpenSSH', version: '8.9p1 Ubuntu 3ubuntu0.6', extra: 'Ubuntu Linux; protocol 2.0', ostype: 'Linux', cpe: LINUX_CPE, banner: 'SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.6' },
      { port: 80, proto: 'tcp', state: 'open', name: 'http', product: 'nginx', version: '1.18.0', extra: 'Ubuntu', scripts: { 'http-title': 'Intranet Portal', 'http-server-header': 'nginx/1.18.0 (Ubuntu)', 'http-robots.txt': '1 disallowed entry \n|_/backup-2026/' } },
      { port: 443, proto: 'tcp', state: 'open', name: 'https', vname: 'ssl/http', product: 'nginx', version: '1.18.0', extra: 'Ubuntu', scripts: { 'http-title': 'Intranet Portal', 'ssl-cert': 'Subject: commonName=web01.range.lab\n| Not valid before: 2026-01-10T00:00:00\n|_Not valid after:  2027-01-10T00:00:00' } },
    ],
  },
  {
    // Windows drops ping and unsolicited packets, so default host discovery misses it.
    ip: range(20), name: 'files.range.lab', rtt: 0.0021, hops: 2, ttl: 127, icmp: false, rfc793: false,
    tcpDefault: { state: 'closed', fw: 'drop' }, udpDefault: { state: 'closed', fw: 'drop' },
    os: { type: 'general purpose', running: 'Microsoft Windows 2019', cpe: 'cpe:/o:microsoft:windows_server_2019', details: 'Microsoft Windows Server 2019', family: 'Windows' },
    services: [
      { port: 135, proto: 'tcp', state: 'open', fw: 'allow', name: 'msrpc', product: 'Microsoft Windows RPC', ostype: 'Windows', cpe: 'cpe:/o:microsoft:windows' },
      { port: 139, proto: 'tcp', state: 'open', fw: 'allow', name: 'netbios-ssn', product: 'Microsoft Windows netbios-ssn', ostype: 'Windows', cpe: 'cpe:/o:microsoft:windows' },
      { port: 445, proto: 'tcp', state: 'open', fw: 'allow', name: 'microsoft-ds' },
      { port: 3389, proto: 'tcp', state: 'open', fw: 'allow', name: 'ms-wbt-server', product: 'Microsoft Terminal Services', ostype: 'Windows', cpe: 'cpe:/o:microsoft:windows', scripts: { 'rdp-ntlm-info': '\n|   Target_Name: RANGE\n|   NetBIOS_Computer_Name: FILES\n|_  Product_Version: 10.0.17763' } },
    ],
  },
  {
    ip: range(30), name: 'db01.range.lab', rtt: 0.0019, hops: 2, ttl: 63, icmp: true, rfc793: true,
    tcpDefault: { state: 'closed', fw: 'allow' }, udpDefault: { state: 'closed', fw: 'allow' }, icmpRateLimit: true,
    os: { type: 'general purpose', running: 'Linux 5.X', cpe: 'cpe:/o:linux:linux_kernel:5', details: 'Linux 5.4 - 5.15', family: 'Linux' },
    services: [
      { port: 22, proto: 'tcp', state: 'open', name: 'ssh', product: 'OpenSSH', version: '8.4p1 Debian 5+deb11u3', extra: 'protocol 2.0', ostype: 'Linux', cpe: LINUX_CPE },
      { port: 3306, proto: 'tcp', state: 'open', name: 'mysql', product: 'MySQL', version: '8.0.36', scripts: { 'mysql-info': '\n|   Protocol: 10\n|   Version: 8.0.36\n|_  Auth Plugin Name: caching_sha2_password' } },
    ],
  },
  {
    ip: range(50), name: 'printer.range.lab', rtt: 0.0024, hops: 2, ttl: 63, icmp: true, rfc793: true,
    tcpDefault: { state: 'closed', fw: 'allow' }, udpDefault: { state: 'closed', fw: 'allow' },
    os: { type: 'printer', running: 'HP embedded', cpe: 'cpe:/h:hp:laserjet', details: 'HP LaserJet printer', family: 'embedded' },
    services: [
      { port: 80, proto: 'tcp', state: 'open', name: 'http', product: 'HP-ChaiSOE', version: '1.0', scripts: { 'http-title': 'HP LaserJet M404' } },
      { port: 631, proto: 'tcp', state: 'open', name: 'ipp', product: 'HP printer ipp' },
      { port: 9100, proto: 'tcp', state: 'open', name: 'jetdirect' },
      { port: 161, proto: 'udp', state: 'open', name: 'snmp', product: 'SNMPv1 server', extra: 'public', scripts: { 'snmp-info': '\n|   enterprise: Hewlett-Packard\n|_  engineIDData: 0001a2b3c4d5' } },
    ],
  },
  {
    // The final target: stateful firewall, one hidden service far outside the top 1000 ports.
    ip: range(66), name: 'vault.range.lab', rtt: 0.0026, hops: 2, ttl: 63, icmp: true, rfc793: true, stateful: true,
    tcpDefault: { state: 'closed', fw: 'drop' }, udpDefault: { state: 'closed', fw: 'drop' },
    os: { type: 'general purpose', running: 'Linux 6.X', cpe: 'cpe:/o:linux:linux_kernel:6', details: 'Linux 6.1 - 6.8', family: 'Linux' },
    services: [
      { port: 22, proto: 'tcp', state: 'open', fw: 'allow', name: 'ssh', product: 'OpenSSH', version: '9.6p1 Ubuntu 3ubuntu13.5', extra: 'Ubuntu Linux; protocol 2.0', ostype: 'Linux', cpe: LINUX_CPE },
      { port: 443, proto: 'tcp', state: 'open', fw: 'allow', name: 'https', vname: 'ssl/http', product: 'nginx', version: '1.24.0', scripts: { 'http-title': 'Vault sign-in', 'ssl-cert': 'Subject: commonName=vault.range.lab\n| Not valid before: 2026-03-01T00:00:00\n|_Not valid after:  2027-03-01T00:00:00' } },
      { port: 47823, proto: 'tcp', state: 'open', fw: 'allow', name: 'unknown', banner: 'VAULT-CTL v1.3 ready. NMAP{gh0st_p0rt_47823}' },
    ],
  },
];

/** Our own machine in the story: an attack box routed to the range. */
export const ATTACKER = { ip: '10.10.99.5', name: 'operator', gateway: '10.10.99.1' };

export const RANGE_NET = '10.10.10';
export const ALL_HOSTS: Host[] = [SCANME, ...RANGE];

export const hostByIp = (ip: string) => ALL_HOSTS.find((h) => h.ip === ip);
export const hostByName = (name: string) => ALL_HOSTS.find((h) => h.name === name.toLowerCase());

/** The service record (or the host's default) for one port. */
export function portTruth(h: Host, port: number, proto: Proto): { state: Truth; fw: Fw; svc?: Service } {
  const svc = h.services.find((s) => s.port === port && s.proto === proto);
  const def = proto === 'tcp' ? h.tcpDefault : h.udpDefault;
  return { state: svc?.state ?? def.state, fw: svc?.fw ?? def.fw, svc };
}
