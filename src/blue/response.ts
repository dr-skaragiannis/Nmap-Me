// Incident response state on the defended side: firewall blocks and IPS mode.
// A blocked source gets nothing back from the training range: no pings, no
// SYN/ACKs, no resets. scanme.nmap.org is not ours to defend, so it is unaffected.
import { RANGE_NET, type Host } from '../nmap/hosts';

export interface Defense {
  /** Source IPs dropped by `iptables -A INPUT -s <ip> -j DROP` on the range gateway. */
  blocked: string[];
  /** Suricata running inline (IPS): `drop` rules block instead of only alerting. */
  ipsDrop: boolean;
}

export const noDefense = (): Defense => ({ blocked: [], ipsDrop: false });

export const inRange = (ip: string) => ip.startsWith(`${RANGE_NET}.`);

/** The host as a blocked source sees it: every packet silently dropped. */
export function shielded(h: Host): Host {
  return {
    ...h,
    icmp: false,
    tcpDefault: { ...h.tcpDefault, fw: 'drop' },
    udpDefault: { ...h.udpDefault, fw: 'drop' },
    services: h.services.map((s) => ({ ...s, fw: 'drop' as const })),
  };
}

/** The model to scan for a target, after the defender's blocks. */
export function defended(ip: string, model: Host | undefined, src: string, d?: Defense): Host | undefined {
  if (!model || !d || !inRange(ip) || !d.blocked.includes(src)) return model;
  return shielded(model);
}
