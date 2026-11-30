import type { Technique } from '../nmap/parse';
import type { ScanResult } from '../nmap/scan';
import type { Alert, Rule } from '../blue/suricata';
import type { Packet } from '../blue/traffic';
import type { Defense } from '../blue/response';

/** Text in both languages: [English, Greek]. */
export type Bi = [en: string, el: string];

/** Pictures for briefing cards (see src/ui/visuals.tsx). */
export type VisualSpec =
  /** Packets exchanged for one probe: what the target sends back decides the port state. */
  | { kind: 'handshake'; tech: Technique; state: 'open' | 'closed' | 'filtered' }
  /** The six port states with what produces each. */
  | { kind: 'states' }
  /** Nmap's phases left to right; `focus` lights one (0 discovery, 1 ports, 2 versions, 3 OS, 4 scripts, 5 output). */
  | { kind: 'pipeline'; focus: number }
  /** A command line, each part labelled. Every token must appear in `cmd`. */
  | { kind: 'anatomy'; cmd: string; parts: [token: string, label: Bi][] }
  /** Real-looking output with notes pinned to lines (0-based). */
  | { kind: 'output'; text: string; notes: [line: number, note: Bi][] }
  /** Timing templates T0..T5 as a bar chart of the time a scan takes. */
  | { kind: 'timing' };

export interface Brief {
  title: Bi;
  /** Short paragraphs; supports **bold**, *italic*, `code`, "- " lists. */
  body: Bi;
  visual?: VisualSpec;
}

/** What a run-objective sees after each command. */
export interface RunCtx {
  line: string;
  /** Simulator result (also computed in live mode, from the same arguments). */
  scan: ScanResult;
  live: boolean;
  /** Blue-team view of the same command: the active rules, the alerts it raised, the packets on the wire, the defences, and what the terminal printed. */
  blue?: { rules: Rule[]; alerts: Alert[]; packets: Packet[]; defense: Defense; shellText: string };
}

export interface Objective {
  /** Unique inside the mission. */
  id: string;
  xp: number;
  title: Bi;
  /** What to do. Supports inline markup. */
  task: Bi;
  hint: Bi;
  /** Shown once done: why it works. */
  solution: Bi;
  /** A command that completes it (run-objectives) or reveals the answer (flags). Tests run it through the simulator. */
  cmd?: string;
  /** Satisfied when a command's result passes this check. */
  run?: (r: RunCtx) => boolean;
  /** Or: the student submits a flag. Compared case-insensitively; an NMAP{...} (or flag{...}) wrapper is optional. */
  flag?: {
    /**
     * recall: a fact from the book · predict: reasoned out before scanning ·
     * lab: read from the lab terminal's output, which is the same for everyone.
     * None depends on the student's network, VM or Nmap build.
     */
    kind: 'recall' | 'predict' | 'lab';
    answers?: string[];
    validate?: (s: string) => boolean;
    format?: 'text' | 'number' | 'exact';
    placeholder?: string;
    /**
     * For answers that depend on where the student scans from (hop counts, latency): a pattern with one
     * capture group. The value it captures in the student's own live-scan output is accepted too.
     */
    fromOutput?: RegExp;
  };
}

export interface Mission {
  /** red: attack the range; blue: defend it (Suricata, incident response). Default red. */
  side?: 'red' | 'blue';
  id: string;
  n: number;
  codename: Bi;
  title: Bi;
  /** One sentence on the mission map. */
  blurb: Bi;
  /** What the radar shows before the first scan. */
  target: string;
  briefing: Brief[];
  objectives: Objective[];
  /** Reference cards for the Codex page. */
  codex: { term: string; detail: Bi }[];
}
