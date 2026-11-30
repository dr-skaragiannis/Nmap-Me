import type { Mission } from '../types';
import { sample } from '../sample';
import { host, opts, SCANME, stateOf } from '../check';

const GW_OUT = sample('sudo nmap 10.10.10.66');

const m: Mission = {
  id: 'knock-knock',
  n: 2,
  codename: ['KNOCK KNOCK', 'ΤΟΚ ΤΟΚ'],
  title: ['Ports and their states', 'Οι θύρες και οι καταστάσεις τους'],
  blurb: ['Learn what open, closed and filtered really mean, and choose which ports to knock on.', 'Μάθετε τι σημαίνουν στην πράξη open, closed και filtered, και διαλέξτε σε ποιες θύρες θα χτυπήσετε.'],
  target: SCANME,
  briefing: [
    {
      title: ['A knock and an answer', 'Ένα χτύπημα και μια απάντηση'],
      body: [
        'A TCP connection starts with a three-way handshake: the client sends **SYN**, the server answers **SYN/ACK**, the client confirms with **ACK**.\n\nNmap only needs the first two steps. A SYN/ACK back means a program is listening: the port is **open**.',
        'Μια σύνδεση TCP ξεκινά με τη χειραψία τριών βημάτων (three-way handshake): ο πελάτης στέλνει **SYN**, ο διακομιστής απαντά **SYN/ACK** και ο πελάτης επιβεβαιώνει με **ACK**.\n\nΣτο Nmap αρκούν τα δύο πρώτα βήματα. Αν επιστρέψει SYN/ACK, κάποιο πρόγραμμα ακούει: η θύρα είναι **ανοιχτή (open)**.',
      ],
      visual: { kind: 'handshake', tech: 'sS', state: 'open' },
    },
    {
      title: ['Nobody home', 'Δεν είναι κανείς μέσα'],
      body: [
        'If no program listens on the port, the operating system itself answers with a **RST** (reset). The host is reachable, the door is just shut: the port is **closed**.\n\nClosed is useful information. It proves the host is up and that nothing in between blocked your packet.',
        'Αν κανένα πρόγραμμα δεν ακούει στη θύρα, απαντά το ίδιο το λειτουργικό σύστημα με **RST** (επαναφορά, reset). Ο υπολογιστής είναι προσβάσιμος, απλώς η πόρτα είναι κλειστή: η θύρα είναι **κλειστή (closed)**.\n\nΚαι το «κλειστή» είναι χρήσιμη πληροφορία. Αποδεικνύει ότι ο υπολογιστής είναι ενεργός και ότι τίποτα ενδιάμεσα δεν μπλόκαρε το πακέτο σας.',
      ],
      visual: { kind: 'handshake', tech: 'sS', state: 'closed' },
    },
    {
      title: ['Silence', 'Σιωπή'],
      body: [
        'Sometimes nothing comes back at all. A **firewall** dropped the probe, so Nmap cannot tell whether a program listens behind it. It retries, waits, and finally reports **filtered**.\n\nSilence is slow: every filtered port costs timeouts. That is why scans of firewalled hosts take longer.',
        'Μερικές φορές δεν επιστρέφει τίποτα. Ένα **τείχος προστασίας (firewall)** απέρριψε σιωπηλά το πακέτο, οπότε το Nmap δεν μπορεί να ξέρει αν ακούει κάποιο πρόγραμμα από πίσω. Ξαναδοκιμάζει, περιμένει και τελικά αναφέρει **φιλτραρισμένη (filtered)**.\n\nΗ σιωπή κοστίζει χρόνο: κάθε φιλτραρισμένη θύρα σημαίνει χρονικά όρια αναμονής (timeouts). Γι’ αυτό οι σαρώσεις υπολογιστών πίσω από firewall αργούν περισσότερο.',
      ],
      visual: { kind: 'handshake', tech: 'sS', state: 'filtered' },
    },
    {
      title: ['Six states', 'Έξι καταστάσεις'],
      body: [
        'Open, closed and filtered cover most scans. Three more appear with special techniques you will meet in mission 4: **unfiltered** (reachable, but open or closed is unknown), **open|filtered** and **closed|filtered** (Nmap cannot decide between the two).\n\nA state is always what Nmap *saw*, never a promise about the machine.',
        'Οι open, closed και filtered καλύπτουν τις περισσότερες σαρώσεις. Άλλες τρεις εμφανίζονται με ειδικές τεχνικές που θα δείτε στην αποστολή 4: **unfiltered** (προσβάσιμη, αλλά άγνωστο αν είναι ανοιχτή ή κλειστή), **open|filtered** και **closed|filtered** (το Nmap δεν μπορεί να διαλέξει ανάμεσα στις δύο).\n\nΗ κατάσταση είναι πάντα αυτό που *είδε* το Nmap, ποτέ εγγύηση για το μηχάνημα.',
      ],
      visual: { kind: 'states' },
    },
    {
      title: ['Choosing the doors', 'Διαλέγοντας πόρτες'],
      body: [
        'By default Nmap tries the 1,000 most common TCP ports. You can choose instead:\n\n- `-p 22,80,31337` a list, `-p 1-1024` a range\n- `-F` fast: only the top **100** ports\n- `--top-ports 10` the N most common ports\n- `-p-` every port, 1 to **65535**\n\nServices on unusual ports are missed by the default scan. Only `-p-` sees everything, and it takes far longer.',
        'Από προεπιλογή το Nmap δοκιμάζει τις 1.000 πιο συνηθισμένες θύρες TCP. Μπορείτε να διαλέξετε εσείς:\n\n- `-p 22,80,31337` λίστα, `-p 1-1024` εύρος\n- `-F` γρήγορη: μόνο οι **100** πιο συχνές θύρες\n- `--top-ports 10` οι N πιο συνηθισμένες θύρες\n- `-p-` όλες οι θύρες, από 1 έως **65535**\n\nΥπηρεσίες σε ασυνήθιστες θύρες ξεφεύγουν από την προεπιλεγμένη σάρωση. Μόνο το `-p-` τα βλέπει όλα, και κάνει πολύ περισσότερη ώρα.',
      ],
      visual: {
        kind: 'anatomy', cmd: 'nmap -p 22,80,31337 scanme.nmap.org',
        parts: [
          ['-p', ['choose ports', 'επιλογή θυρών']],
          ['22,80,31337', ['comma list; ranges like 1-1024 work too', 'λίστα με κόμματα· δουλεύουν και εύρη όπως 1-1024']],
          ['scanme.nmap.org', ['target', 'στόχος']],
        ],
      },
    },
    {
      title: ['Meeting a firewall', 'Συνάντηση με firewall'],
      body: [
        'A host in the training range sits behind a firewall that drops everything except a few ports. The dropped ports never answer, and the few allowed ones show their real state. The gateway has a firewall too: scan it yourself and see.',
        'Ένας υπολογιστής του δικτύου εκπαίδευσης βρίσκεται πίσω από firewall που απορρίπτει τα πάντα εκτός από λίγες θύρες. Οι θύρες που απορρίπτονται δεν απαντούν ποτέ, ενώ οι λίγες επιτρεπόμενες δείχνουν την πραγματική τους κατάσταση. Και η πύλη (gateway) έχει firewall: σαρώστε τη μόνοι σας και δείτε.',
      ],
      visual: {
        kind: 'output', text: GW_OUT,
        notes: [
          [3, ['no answer at all from 998 ports', 'καμία απάντηση από 998 θύρες']],
          [5, ['allowed through, and listening', 'περνά το firewall και ακούει']],
        ],
      },
    },
  ],
  objectives: [
    {
      id: 'pick-ports', xp: 20,
      title: ['Knock on chosen doors', 'Χτυπήστε συγκεκριμένες πόρτες'],
      task: ['Scan only ports 22, 80 and 31337 of scanme.nmap.org with `-p`.', 'Σαρώστε μόνο τις θύρες 22, 80 και 31337 του scanme.nmap.org με `-p`.'],
      hint: ['Ports go after -p, separated by commas, no spaces.', 'Οι θύρες μπαίνουν μετά το -p, χωρισμένες με κόμματα, χωρίς κενά.'],
      solution: ['`nmap -p 22,80,31337 scanme.nmap.org` scans three ports instead of 1,000, so it finishes almost at once.', 'Το `nmap -p 22,80,31337 scanme.nmap.org` σαρώνει τρεις θύρες αντί για 1.000, γι’ αυτό τελειώνει σχεδόν αμέσως.'],
      cmd: 'nmap -p 22,80,31337 scanme.nmap.org',
      run: (r) => stateOf(host(r, SCANME), 31337) !== undefined,
    },
    {
      id: 'closed-reply', xp: 25,
      title: ["How a closed door answers", "Πώς απαντά μια κλειστή πόρτα"],
      task: ["Predict it: a SYN reaches a **closed** port on a reachable host. Which TCP flag does the reply carry?", "Προβλέψτε: ένα SYN φτάνει σε **κλειστή** θύρα ενός προσβάσιμου υπολογιστή. Ποια σημαία TCP έχει η απάντηση;"],
      hint: ["Nothing listens, so the host refuses: the flag that resets a connection.", "Δεν ακούει τίποτα, άρα ο υπολογιστής αρνείται: η σημαία που επαναφέρει μια σύνδεση."],
      solution: ["**RST** (with ACK). That answer is what makes a port **closed** rather than **filtered**: the host is reachable, nothing listens. Silence would mean a firewall dropped the probe.", "**RST** (μαζί με ACK). Αυτή η απάντηση κάνει μια θύρα **closed** και όχι **filtered**: ο υπολογιστής είναι προσβάσιμος, αλλά δεν ακούει τίποτα. Η σιωπή θα σήμαινε ότι ένα τείχος απέρριψε το πακέτο."],
      cmd: "nmap -p 22,80,443 scanme.nmap.org",
      flag: { kind: 'predict', answers: ["RST", "reset", "rst/ack", "rst-ack", "rst ack", "rst,ack"], placeholder: "NMAP{FLAG}" },
    },
    {
      id: 'fast', xp: 15,
      title: ['Fast mode', 'Γρήγορη λειτουργία'],
      task: ['Run a fast scan of scanme.nmap.org with `-F`.', 'Τρέξτε γρήγορη σάρωση του scanme.nmap.org με `-F`.'],
      hint: ['-F is a port-selection option, like -p: it goes before the target.', 'Το -F είναι επιλογή θυρών, όπως το -p: μπαίνει πριν από τον στόχο.'],
      solution: ['-F keeps only the most common ports. Notice what is missing: 9929 is not among them.', 'Το -F κρατά μόνο τις πιο συνηθισμένες θύρες. Προσέξτε τι λείπει: η 9929 δεν είναι ανάμεσά τους.'],
      cmd: 'nmap -F scanme.nmap.org',
      run: (r) => !!host(r, SCANME) && opts(r)?.ports.kind === 'top' && (opts(r)?.ports as { n: number }).n === 100,
    },
    {
      id: 'fast-count', xp: 20,
      title: ['How many in fast mode?', 'Πόσες στη γρήγορη λειτουργία;'],
      task: ['How many ports in total did the `-F` scan try?', 'Πόσες θύρες συνολικά δοκίμασε η σάρωση με `-F`;'],
      hint: ['Add the open rows to the number in "Not shown".', 'Προσθέστε τις ανοιχτές γραμμές στον αριθμό του «Not shown».'],
      solution: ['**100**: 2 open plus 98 closed. Fast mode trades coverage for time, so it missed 9929.', '**100**: 2 ανοιχτές συν 98 κλειστές. Η γρήγορη λειτουργία θυσιάζει την κάλυψη για τον χρόνο, γι’ αυτό έχασε την 9929.'],
      cmd: 'nmap -F scanme.nmap.org',
      flag: { kind: 'recall', answers: ['100'], format: 'number', placeholder: 'NMAP{n}' },
    },
    {
      id: 'all-ports', xp: 30,
      title: ['Every single door', 'Όλες οι πόρτες'],
      task: ['Scan **all 65,535** TCP ports of scanme.nmap.org.', 'Σαρώστε **και τις 65.535** θύρες TCP του scanme.nmap.org.'],
      hint: ['A dash alone after -p means "from 1 to 65535": `-p-`.', 'Μια σκέτη παύλα μετά το -p σημαίνει «από 1 έως 65535»: `-p-`.'],
      solution: ['`nmap -p- scanme.nmap.org` takes minutes instead of seconds. On real engagements it is how hidden services are found.', 'Το `nmap -p- scanme.nmap.org` κάνει λεπτά αντί για δευτερόλεπτα. Σε πραγματικούς ελέγχους, έτσι βρίσκονται οι κρυμμένες υπηρεσίες.'],
      cmd: 'nmap -p- scanme.nmap.org',
      run: (r) => !!host(r, SCANME) && opts(r)?.ports.kind === 'list' && !!(opts(r)?.ports as { all?: boolean }).all,
    },
    {
      id: 'all-option', xp: 20,
      title: ["Every port in three characters", "Όλες οι θύρες σε τρεις χαρακτήρες"],
      task: ["Which short option means the same as `-p 1-65535`?", "Ποια σύντομη επιλογή σημαίνει το ίδιο με το `-p 1-65535`;"],
      hint: ["A range with both ends left out.", "Ένα εύρος χωρίς αρχή και τέλος."],
      solution: ["`-p-`: an open range from 1 to 65535. It sends about 65 times more probes than a default scan, so save the result (`-oN`) and reuse it instead of repeating it.", "`-p-`: ανοιχτό εύρος από 1 έως 65535. Στέλνει περίπου 65 φορές περισσότερα πακέτα από μια βασική σάρωση, γι’ αυτό αποθηκεύστε το αποτέλεσμα (`-oN`) και ξαναχρησιμοποιήστε το αντί να το επαναλαμβάνετε."],
      cmd: "nmap -p- scanme.nmap.org",
      flag: { kind: 'recall', answers: ["-p-", "-p 1-65535", "-p1-65535"], placeholder: "NMAP{-x-}" },
    },
    {
      id: 'filtered', xp: 30,
      title: ['The silent gateway', 'Η σιωπηλή πύλη'],
      task: ['Scan the training range gateway `10.10.10.1`. What state do **most** of its ports show?', 'Σαρώστε την πύλη του δικτύου εκπαίδευσης `10.10.10.1`. Σε ποια κατάσταση εμφανίζονται οι **περισσότερες** θύρες της;'],
      hint: ['Look at the "Not shown" line after `nmap 10.10.10.1`.', 'Δείτε τη γραμμή «Not shown» μετά το `nmap 10.10.10.1`.'],
      solution: ['**filtered**: 997 ports never answered because the firewall drops them. Only 53, 80 and 443 are let through.', '**filtered**: 997 θύρες δεν απάντησαν ποτέ, επειδή το firewall τις απορρίπτει. Περνούν μόνο οι 53, 80 και 443.'],
      cmd: 'nmap 10.10.10.1',
      flag: { kind: 'lab', answers: ['filtered'], placeholder: 'NMAP{state}' },
    },
  ],
  codex: [
    { term: 'open / closed / filtered', detail: ['SYN/ACK back / RST back / no answer (firewall).', 'Επιστρέφει SYN/ACK / επιστρέφει RST / καμία απάντηση (firewall).'] },
    { term: '-p 22,80 · -p 1-1024', detail: ['Scan a list or a range of ports.', 'Σάρωση λίστας ή εύρους θυρών.'] },
    { term: '-F · --top-ports N', detail: ['Top 100 ports · the N most common ports.', 'Οι 100 πιο συχνές θύρες · οι N πιο συνηθισμένες θύρες.'] },
    { term: '-p-', detail: ['All 65,535 ports. Slow, but finds services on unusual ports.', 'Και οι 65.535 θύρες. Αργό, αλλά βρίσκει υπηρεσίες σε ασυνήθιστες θύρες.'] },
  ],
};

export default m;
