// Badges: one-off achievements for things worth noticing, never for grinding.
import type { ScanResult } from '../nmap/scan';
import type { Bi } from './types';

export interface BadgeCtx { line: string; scan?: ScanResult; live: boolean; text: string }

export interface Badge { id: string; name: Bi; detail: Bi; test: (c: BadgeCtx) => boolean }

const up = (c: BadgeCtx, name: string) => !!c.scan?.ok && c.scan.hosts.some((h) => h.up && (h.model?.name === name || h.ip === name));

export const BADGES: Badge[] = [
  {
    id: 'scope', name: ['Rules of Engagement', 'Κανόνες εμπλοκής'],
    detail: ['Read your scope before scanning.', 'Διαβάσατε το εύρος σας πριν σαρώσετε.'],
    test: (c) => /^cat\s+scope\.txt\b/.test(c.line.trim()),
  },
  {
    id: 'first-contact', name: ['First Contact', 'Πρώτη επαφή'],
    detail: ['Scanned scanme.nmap.org.', 'Σαρώσατε το scanme.nmap.org.'],
    test: (c) => up(c, 'scanme.nmap.org'),
  },
  {
    id: 'root', name: ['Raw Packets', 'Ωμά πακέτα'],
    detail: ['Ran a scan as root.', 'Τρέξατε σάρωση ως root.'],
    test: (c) => !!c.scan?.ok && !!c.scan.opts?.privileged,
  },
  {
    id: 'full-spectrum', name: ['Full Spectrum', 'Πλήρες φάσμα'],
    detail: ['Scanned all 65,535 TCP ports of a host.', 'Σαρώσατε και τις 65.535 θύρες TCP ενός υπολογιστή.'],
    test: (c) => !!c.scan?.ok && c.scan.hosts.some((h) => h.scanned.tcp === 65535),
  },
  {
    id: 'ghost-host', name: ['Ghost Host', 'Υπολογιστής-φάντασμα'],
    detail: ['Found the Windows host that ignores ping.', 'Βρήκατε τον υπολογιστή Windows που αγνοεί το ping.'],
    test: (c) => up(c, 'files.range.lab'),
  },
  {
    id: 'fingerprint', name: ['Fingerprinter', 'Αποτυπωτής'],
    detail: ['Identified an operating system with -O.', 'Αναγνωρίσατε λειτουργικό σύστημα με -O.'],
    test: (c) => !!c.scan?.ok && c.scan.hosts.some((h) => h.os),
  },
  {
    id: 'scripter', name: ['Script Doctor', 'Γιατρός σεναρίων'],
    detail: ['Ran an NSE script that reported something.', 'Τρέξατε σενάριο NSE που ανέφερε κάτι.'],
    test: (c) => !!c.scan?.ok && c.scan.hosts.some((h) => h.ports.some((p) => p.scripts.length)),
  },
  {
    id: 'archivist', name: ['Archivist', 'Αρχειοθέτης'],
    detail: ['Saved a scan in all three formats with -oA.', 'Αποθηκεύσατε σάρωση και στις τρεις μορφές με -oA.'],
    test: (c) => !!c.scan?.ok && Object.keys(c.scan.files).length >= 3,
  },
  {
    id: 'flag', name: ['Vault Breaker', 'Διαρρήκτης θησαυροφυλακίου'],
    detail: ['Read the hidden flag on vault.range.lab.', 'Διαβάσατε την κρυφή σημαία στο vault.range.lab.'],
    test: (c) => c.text.includes('NMAP{gh0st_p0rt_47823}'),
  },
  {
    id: 'live', name: ['Live Wire', 'Ζωντανή γραμμή'],
    detail: ['Sent real packets to scanme.nmap.org from live mode.', 'Στείλατε πραγματικά πακέτα στο scanme.nmap.org σε ζωντανή λειτουργία.'],
    test: (c) => c.live,
  },
];
