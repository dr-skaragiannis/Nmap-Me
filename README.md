# NmapLab

A gamified, bilingual (English / Ελληνικά) desktop lab in **network reconnaissance with Nmap**
for undergraduates. Eleven operations, CTF style: students type real `nmap` commands into a
terminal, watch every probe fly on a live radar, and capture flags hidden in the scan output.
The main target is **scanme.nmap.org**, the host the Nmap project keeps for practice; a simulated
training range (`10.10.10.0/24`) covers what scanme cannot show (host discovery, firewalls,
Windows, a hidden service).

Ένα παιχνιδοποιημένο, δίγλωσσο εργαστήριο αναγνώρισης δικτύων με το Nmap: έντεκα επιχειρήσεις,
πραγματικές εντολές `nmap`, ζωντανό ραντάρ και σημαίες (flags) μέσα στην έξοδο των σαρώσεων.

**Play:** https://dr-skaragiannis.github.io/Nmap-Me/ (static edition, the same game as the server one).
With no server it runs the server's API inside the browser (`src/game/localServer.ts`): callsign + PIN
accounts, leaderboard with first bloods and live feed, profiles, chat and the live educator view, for
everyone who uses that computer. Settings backs up and restores the whole computer; students on other
computers export their progress and the educator imports the files. To share one leaderboard and chat
across the whole class, deploy the server (below) and open
`https://dr-skaragiannis.github.io/Nmap-Me/?server=https://<your-server>` or enter it in Settings.

## Operations
Red team: 1. First contact · 2. Ports and their states · 3. Host discovery · 4. Scan techniques ·
5. Service and version detection · 6. OS fingerprinting and `-A` · 7. The Nmap Scripting Engine ·
8. Timing, output formats and the vault.
Blue team: 9. Blue shift (Suricata rules, eve.json, fast.log, tcpdump) ·
10. Containment (incident response: analysis, `iptables` containment, verification, lessons learned).
Both sides: 11. Smoke and mirrors (spotting a middlebox from ttl, latency and hops; fragmentation, decoys,
source port 53 and `--badsum`, and what each looks like to the sensor; book ch. 2, 7 and 10).

**Why your Kali scan shows more ports than the book.** From Kali in VirtualBox with NAT (and behind many
school or company networks) scanme seems to have 53, 443 and 8080 open too, every reply with `ttl 255`,
latency of a few milliseconds and a one-hop traceroute. The NAT engine completes the handshakes itself;
`-O` even fingerprints it as "Oracle Virtualbox lwIP NAT bridge". Operation 1 warns about it and operation 11
teaches how to prove it with the real captures. No flag asks what the student's own network showed.

Flags use the format `NMAP{...}` of the book *Nmap στην πράξη* and come in three kinds, none of
which depends on the student's network, VM or Nmap build: **recall** (facts from the briefings and
the book), **prediction** (reasoned from how the probes work) and **lab** (read from the lab
terminal, which prints the same for everyone).

Run-objectives are checked from the result of the command; flags are typed by the student. XP and
seven ranks, ten badges, hints (−25 % XP) and worked solutions (−60 % XP), a mission map, a codex,
and online a leaderboard with first bloods and a live feed. Two colour themes: Night and Framework
(after frame.work; values approximate).

## Blue team
Every scan of the training range also produces the packets on the wire (`src/blue/traffic.ts`).
A Suricata rule engine with real syntax (`src/blue/suricata.ts`: flags, content/nocase,
http.user_agent, itype/icode, detection_filter, threshold, flow...) turns them into eve.json and
fast.log alerts in Suricata's own formats. The SOC console shows the wire, the rule editor
(`suricata -T` validation) and the logs. Containment with `iptables` changes the simulated network,
so the next scan shows everything filtered.

The reference rules (`tools/reference.rules`) were checked with Suricata 8.0.8 on Kali against real Nmap
7.99 traffic captured on loopback: every rule that can fire outside the training range does
(`tools/verify-suricata.sh`, `tools/verify-icmp.sh`). Decoys (`-D`) appear as extra sources on the wire,
so the SOC console shows what an analyst sees: several scanners, one of them real.

## Players, profiles, chat and the educator view
- **Profiles:** every operator has an avatar in one of six themes (cyberpunk, fantasy, gothic, halloween,
  hacker terminal, 8-bit retro, six variants each, drawn as SVG), a short bio, hobbies and skills, plus a
  spider chart of their progress. Offline the profile stays in the browser; online it is on the server.
- **Persistence:** offline, progress is in the browser and can be exported to a file and imported on another
  computer (Settings). Online, the server keeps players, saves, solves, profiles and chat in Postgres
  (or `.data/nmaplab.json`).
- **Chat:** one channel per class server, with avatars; educators can remove messages.
- **Educator view:** KPIs, a scoreboard with per-operation progress, a spider chart (class average against a
  chosen student), students per finished operation (bars), XP against flag accuracy (scatter), the hardest
  flags and a heat strip of every objective; CSV export. Online it updates live (educators unlock it with
  the `EDUCATOR_CODE` of the server); offline it is built from the progress files students hand in.

## How the scans work
- **Simulation (default):** `src/nmap/` is a deterministic Nmap 7.95 simulator: argument parser,
  per-technique probe logic (SYN/connect/ACK/FIN/NULL/Xmas/UDP against open, closed, dropped and
  rejected ports, stateful firewalls, non-RFC-793 Windows stacks), host discovery, `-sV`, `-O`,
  NSE scripts, timing estimates and `-oN/-oG/-oX/-oA` files you can `cat` and `grep`.
  The scanme.nmap.org model was checked against the real host on 2026-11-30: address and IPv6,
  open ports 22/80/9929 (31337 now refuses), `SSH-2.0-OpenSSH_6.6.1p1 Ubuntu-2ubuntu2.13`,
  `Apache/2.4.7 (Ubuntu)`, the page title, NTP on 123/udp and the four SSH host key fingerprints.
- **Live mode (desktop app):** with nmap installed, the SIM/LIVE switch runs the real nmap, but
  only against scanme.nmap.org. `src-tauri/src/lib.rs` validates every argument (allow-list of
  options and scripts, one target, no file output, `-T4` at most, `-sU` only with `-p`) and caps a
  session at 20 live scans. Objectives are still checked against the simulator; flags that depend
  on the student's network (the hop count) also accept the value from their own live output.

Students scan only scanme.nmap.org and the simulated range; the app refuses anything else.

## Deploy on Render
`render.yaml` is a Blueprint: Render → New → Blueprint → this repository. It creates the web
service (`npm ci && npm run build`, `npm start`) and a Postgres database (`DATABASE_URL`).
`server/server.mjs` serves the game and the API (callsign + PIN accounts with scrypt, saves,
leaderboard, scoreboard, profiles, chat, educator statistics). Set `EDUCATOR_CODE` (the Blueprint generates
one: read it in the Render dashboard) and give it only to educators. `ALLOW_ORIGIN` (default `*`) lists the
sites allowed to call the API, e.g. `https://dr-skaragiannis.github.io` for the static edition. Without `DATABASE_URL` it stores players in `.data/nmaplab.json`
(set `DATA_DIR` to a persistent disk to keep them across deploys).

## Development
```bash
npm install
npm run dev            # http://localhost:5176 (proxies /api to npm start on :8080)
npm start              # the server: game + API on :8080 (after npm run build)
npm run build:html     # static edition in html/ (published to GitHub Pages)
npm test               # engine, every objective's command and answer
npm run tauri build    # Windows installer (NSIS); fullscreen window, F11 toggles
cd src-tauri && cargo test   # live-mode argument validation
```
Check the recall and prediction flags against the real Nmap on Kali: `sudo bash tools/verify-scanme.sh`
(no scans of scanme.nmap.org; probes only localhost and a documentation address). On Kali 2026.2 with
Nmap 7.99 and Suricata 8.0.8 (30/11/2026): 26 of 26 checkable flags pass, all reference rules fire, and
`npm test` passes there too, including `tests/game/solver.test.ts`, which plays all eleven operations in
order through the lab terminal and finishes every objective with full XP. The static html/ edition was
also played through its real interface in Chrome (sign up, every guide command typed in the terminal, every
flag submitted): 83 of 83 objectives accepted, 2190/2190 XP, no page errors.

## Credits
Impact effects and lettering: [Sakuga VFX](https://github.com/finktheartist/sakuga-vfx) (MIT),
vendored in `public/vendor/`, re-themed per colour theme, with English/Greek lettering. Radar and HUD inspired by the agent visualisers at atsmatrix.com.
Fonts: Play and JetBrains Mono (OFL).
