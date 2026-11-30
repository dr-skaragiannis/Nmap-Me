import type { Mission } from '../types';
import { sample } from '../sample';
import { host, opts } from '../check';

const SWEEP_OUT = sample('sudo nmap -sn --reason 10.10.10.1-10');

const DOWN_OUT = `Starting Nmap 7.99 ( https://nmap.org ) at 2026-11-30 09:41 EET
Note: Host seems down. If it is really up, but blocking our ping probes, try -Pn
Nmap done: 1 IP address (0 hosts up) scanned in 0.15 seconds`;

const RANGE = '10.10.10.0/24';

const m: Mission = {
  id: 'lights-in-the-dark',
  n: 3,
  codename: ['LIGHTS IN THE DARK', 'ΦΩΤΑ ΣΤΟ ΣΚΟΤΑΔΙ'],
  title: ['Host discovery', 'Ανίχνευση υπολογιστών'],
  blurb: ['Sweep the 256 addresses of the training range and find every machine, even the one that will not answer a ping.', 'Σαρώστε τις 256 διευθύνσεις του δικτύου εκπαίδευσης και βρείτε κάθε μηχάνημα, ακόμη κι εκείνο που δεν απαντά σε ping.'],
  target: RANGE,
  briefing: [
    {
      title: ['Is anybody home?', 'Είναι κανείς εδώ;'],
      body: [
        'Before knocking on ports, Nmap asks a simpler question for every address: is a machine there at all? This is **host discovery**, and on a network it saves enormous time: scanning 1,000 ports on 251 empty addresses would be pure waiting.\n\nThe training range `10.10.10.0/24` is simulated inside NmapLab. It holds a handful of machines among 256 addresses.',
        'Πριν χτυπήσει θύρες, το Nmap κάνει για κάθε διεύθυνση μια πιο απλή ερώτηση: υπάρχει καν μηχάνημα εκεί; Αυτή είναι η **ανίχνευση υπολογιστών (host discovery)**, και σε ένα δίκτυο γλιτώνει τεράστιο χρόνο: η σάρωση 1.000 θυρών σε 251 άδειες διευθύνσεις θα ήταν σκέτη αναμονή.\n\nΤο δίκτυο εκπαίδευσης `10.10.10.0/24` προσομοιώνεται μέσα στο NmapLab. Έχει μια χούφτα μηχανήματα ανάμεσα σε 256 διευθύνσεις.',
      ],
      visual: { kind: 'pipeline', focus: 0 },
    },
    {
      title: ['Just the list', 'Μόνο η λίστα'],
      body: [
        '`-sL` sends **no packets** to the targets. It only expands the address range and looks up each address in DNS, so names leak out without touching a single host.\n\nThat is why its last line always says "0 hosts up": it never checked.',
        'Το `-sL` **δεν στέλνει κανένα πακέτο** στους στόχους. Απλώς αναπτύσσει το εύρος διευθύνσεων και αναζητά κάθε διεύθυνση στο DNS, έτσι τα ονόματα αποκαλύπτονται χωρίς να αγγίξετε κανέναν υπολογιστή.\n\nΓι’ αυτό η τελευταία του γραμμή γράφει πάντα «0 hosts up»: δεν έλεγξε ποτέ.',
      ],
      visual: {
        kind: 'anatomy', cmd: 'nmap -sL 10.10.10.0/24',
        parts: [
          ['-sL', ['list scan: DNS names only, no probes', 'σάρωση λίστας: μόνο ονόματα DNS, κανένα πακέτο']],
          ['10.10.10.0/24', ['256 addresses, 10.10.10.0 to .255', '256 διευθύνσεις, από 10.10.10.0 έως .255']],
        ],
      },
    },
    {
      title: ['The ping sweep', 'Η σάρωση ping'],
      body: [
        '`-sn` discovers hosts and stops there: no port scan. Run as root (`sudo`), Nmap sends four probes to each address:\n\n- an ICMP **echo** request (the classic ping)\n- a TCP **SYN** to port 443\n- a TCP **ACK** to port 80\n- an ICMP **timestamp** request\n\nAny reply means the host is up. Without sudo, Nmap cannot craft raw packets and falls back to full TCP connections to ports 80 and 443.',
        'Το `-sn` ανιχνεύει υπολογιστές και σταματά εκεί: καμία σάρωση θυρών. Όταν τρέχει ως διαχειριστής (`sudo`), το Nmap στέλνει τέσσερα δοκιμαστικά πακέτα (probes) σε κάθε διεύθυνση:\n\n- αίτημα ICMP **echo** (το κλασικό ping)\n- TCP **SYN** στη θύρα 443\n- TCP **ACK** στη θύρα 80\n- αίτημα ICMP **timestamp**\n\nΟποιαδήποτε απάντηση σημαίνει ότι ο υπολογιστής είναι ενεργός. Χωρίς sudo, το Nmap δεν μπορεί να φτιάξει ακατέργαστα πακέτα (raw packets) και καταφεύγει σε πλήρεις συνδέσεις TCP στις θύρες 80 και 443.',
      ],
      visual: {
        kind: 'anatomy', cmd: 'sudo nmap -sn 10.10.10.0/24',
        parts: [
          ['sudo', ['root: raw ICMP and TCP probes', 'διαχειριστής: ακατέργαστα πακέτα ICMP και TCP']],
          ['-sn', ['discovery only, no port scan', 'μόνο ανίχνευση, χωρίς σάρωση θυρών']],
          ['10.10.10.0/24', ['the whole training range', 'όλο το δίκτυο εκπαίδευσης']],
        ],
      },
    },
    {
      title: ['Who answered, and how', 'Ποιος απάντησε, και πώς'],
      body: [
        'Add `--reason` and Nmap tells you which probe each host answered. Every host here answered the ping with an **echo-reply**.\n\nCompare the list with the DNS names from `-sL`. If a named machine is missing, either it is off, or it is ignoring you.',
        'Προσθέστε `--reason` και το Nmap σας λέει σε ποιο probe απάντησε κάθε υπολογιστής. Εδώ όλοι απάντησαν στο ping με **echo-reply**.\n\nΣυγκρίνετε τη λίστα με τα ονόματα DNS από το `-sL`. Αν λείπει κάποιο μηχάνημα με όνομα, είτε είναι κλειστό είτε σας αγνοεί.',
      ],
      visual: {
        kind: 'output', text: SWEEP_OUT,
        notes: [
          [2, ['answered the ICMP echo request', 'απάντησε στο αίτημα ICMP echo']],
          [5, ['10 addresses tried, 2 answered', 'δοκιμάστηκαν 10 διευθύνσεις, απάντησαν 2']],
        ],
      },
    },
    {
      title: ['Hosts that ignore ping', 'Υπολογιστές που αγνοούν το ping'],
      body: [
        'Windows firewalls drop ping and unsolicited packets by default, so the four probes get nothing back and Nmap concludes the host is down. Two ways around it:\n\n- `-Pn` skips discovery and treats every target as up (slow on a whole network: every port of every address)\n- a **custom probe** to a port the host really uses, e.g. `-PS445` (SYN to the Windows file-sharing port)\n\nAdd `-n` to skip DNS lookups: faster and quieter, but you see only addresses.',
        'Τα firewall των Windows απορρίπτουν από προεπιλογή το ping και τα αυτόκλητα πακέτα, οπότε τα τέσσερα probes δεν παίρνουν απάντηση και το Nmap συμπεραίνει ότι ο υπολογιστής είναι ανενεργός. Δύο τρόποι να το παρακάμψετε:\n\n- το `-Pn` παραλείπει την ανίχνευση και θεωρεί κάθε στόχο ενεργό (αργό σε ολόκληρο δίκτυο: κάθε θύρα κάθε διεύθυνσης)\n- ένα **δικό σας probe** σε θύρα που ο υπολογιστής πραγματικά χρησιμοποιεί, π.χ. `-PS445` (SYN στη θύρα κοινής χρήσης αρχείων των Windows)\n\nΠροσθέστε `-n` για να μη γίνονται αναζητήσεις DNS: πιο γρήγορο και πιο διακριτικό, αλλά βλέπετε μόνο διευθύνσεις.',
      ],
      visual: {
        kind: 'output', text: DOWN_OUT,
        notes: [[1, ['no reply to any of the four probes', 'καμία απάντηση σε κανένα από τα τέσσερα probes']]],
      },
    },
  ],
  objectives: [
    {
      id: 'list', xp: 15,
      title: ['Read the phone book', 'Διαβάστε τον τηλεφωνικό κατάλογο'],
      task: ['List the training range without sending a single probe: `nmap -sL 10.10.10.0/24`', 'Απαριθμήστε το δίκτυο εκπαίδευσης χωρίς να στείλετε ούτε ένα probe: `nmap -sL 10.10.10.0/24`'],
      hint: ['-sL is the list scan. Give it the whole /24.', 'Το -sL είναι η σάρωση λίστας. Δώστε του ολόκληρο το /24.'],
      solution: ['Nmap printed all 256 addresses and the DNS name of each one that has a name, then "0 hosts up": it never checked.', 'Το Nmap τύπωσε και τις 256 διευθύνσεις και το όνομα DNS όσων έχουν όνομα, και μετά «0 hosts up»: δεν έλεγξε ποτέ.'],
      cmd: 'nmap -sL 10.10.10.0/24',
      run: (r) => r.scan.ok && opts(r)?.discovery === 'sL' && r.scan.addresses === 256,
    },
    {
      id: 'syn-probe', xp: 25,
      title: ["The probe to 443", "Το πακέτο προς την 443"],
      task: ["As root, default host discovery sends four probes: ICMP echo, a TCP **SYN to one port**, a TCP ACK to port 80 and ICMP timestamp. Which port gets the SYN?", "Ως root, η προεπιλεγμένη ανακάλυψη στέλνει τέσσερα πακέτα: ICMP echo, ένα TCP **SYN σε μία θύρα**, ένα TCP ACK στη θύρα 80 και ICMP timestamp. Σε ποια θύρα πάει το SYN;"],
      hint: ["The port of HTTPS: almost every web-facing host answers on it.", "Η θύρα του HTTPS: σχεδόν κάθε υπολογιστής που βλέπει στο web απαντά σε αυτήν."],
      solution: ["**443**. A SYN/ACK or a RST from 443 proves the host is alive even when ping is blocked. The Windows host here drops all four probes, which is why it needs `-Pn` or a probe it does answer, like `-PS445`.", "**443**. Ένα SYN/ACK ή ένα RST από την 443 αποδεικνύει ότι ο υπολογιστής ζει, ακόμη κι αν το ping είναι μπλοκαρισμένο. Ο υπολογιστής Windows εδώ απορρίπτει και τα τέσσερα πακέτα, γι’ αυτό χρειάζεται `-Pn` ή ένα πακέτο που απαντά, όπως το `-PS445`."],
      cmd: "sudo nmap -sn 10.10.10.0/24",
      flag: { kind: 'recall', answers: ["443", "443/tcp"], placeholder: "NMAP{port}" },
    },
    {
      id: 'sweep', xp: 25,
      title: ['Ping sweep', 'Σάρωση ping'],
      task: ['As root, run a ping sweep of the whole range with `-sn`.', 'Ως διαχειριστής, τρέξτε σάρωση ping σε όλο το δίκτυο με `-sn`.'],
      hint: ['Ping scans skip the port scan entirely, and raw ICMP probes need root.', 'Η σάρωση ping παραλείπει εντελώς τη σάρωση θυρών, και τα ωμά πακέτα ICMP χρειάζονται root.'],
      solution: ['With sudo Nmap sent ICMP echo, SYN to 443, ACK to 80 and ICMP timestamp to all 256 addresses, and skipped the port scan.', 'Με sudo το Nmap έστειλε ICMP echo, SYN στη 443, ACK στην 80 και ICMP timestamp και στις 256 διευθύνσεις, και παρέλειψε τη σάρωση θυρών.'],
      cmd: 'sudo nmap -sn 10.10.10.0/24',
      run: (r) => r.scan.ok && opts(r)?.discovery === 'sn' && !!opts(r)?.privileged && r.scan.addresses === 256,
    },
    {
      id: 'up-count', xp: 20,
      title: ['Lights on', 'Αναμμένα φώτα'],
      task: ['How many hosts did the ping sweep find **up**?', 'Πόσους **ενεργούς** υπολογιστές βρήκε η σάρωση ping;'],
      hint: ['The last line says "(N hosts up)".', 'Η τελευταία γραμμή γράφει «(N hosts up)».'],
      solution: ['**5**. But `-sL` showed 6 names, so one machine is missing.', '**5**. Όμως το `-sL` έδειξε 6 ονόματα, άρα λείπει ένα μηχάνημα.'],
      cmd: 'sudo nmap -sn 10.10.10.0/24',
      flag: { kind: 'lab', answers: ['5'], format: 'number', placeholder: 'NMAP{n}' },
    },
    {
      id: 'ghost', xp: 35,
      title: ['Find the ghost', 'Βρείτε το φάντασμα'],
      task: ['Make Nmap report **files.range.lab** as up. Default ping probes will not work.', 'Κάντε το Nmap να αναφέρει το **files.range.lab** ως ενεργό. Τα προεπιλεγμένα probes δεν θα πιάσουν.'],
      hint: ['Windows drops ping. Either tell Nmap to assume the host is up, or send the discovery probe to a port a Windows file server keeps open.', 'Τα Windows απορρίπτουν το ping. Είτε πείτε στο Nmap να θεωρήσει τον υπολογιστή ενεργό, είτε στείλτε το πακέτο ανίχνευσης (probe) σε θύρα που ένας διακομιστής αρχείων Windows κρατά ανοιχτή.'],
      solution: ['The SYN to port 445 got a SYN/ACK: the host was up all along, it just ignored ping. Notice that this sweep missed gw and vault instead, because they drop 445. Discovery is only as good as the probes you choose.', 'Το SYN στη θύρα 445 πήρε SYN/ACK: ο υπολογιστής ήταν ενεργός από την αρχή, απλώς αγνοούσε το ping. Προσέξτε ότι αυτή η σάρωση έχασε τα gw και vault, επειδή απορρίπτουν την 445. Η ανίχνευση είναι τόσο καλή όσο τα probes που διαλέγετε.'],
      cmd: 'sudo nmap -sn -PS445 10.10.10.0/24',
      run: (r) => !!host(r, '10.10.10.20'),
    },
    {
      id: 'ghost-ip', xp: 25,
      title: ['Name the ghost', 'Ονομάστε το φάντασμα'],
      task: ['Submit the **IP address** of the host that ignores ping.', 'Υποβάλετε τη **διεύθυνση IP** του υπολογιστή που αγνοεί το ping.'],
      hint: ['It is the address of files.range.lab.', 'Είναι η διεύθυνση του files.range.lab.'],
      solution: ['`10.10.10.20`, a Windows file server. Its firewall drops ICMP and unsolicited TCP, yet it serves files on 445 to anyone who asks.', '`10.10.10.20`, ένας διακομιστής αρχείων Windows. Το firewall του απορρίπτει το ICMP και το αυτόκλητο TCP, κι όμως εξυπηρετεί αρχεία στην 445 σε όποιον ζητήσει.'],
      cmd: 'sudo nmap -sn -PS445 10.10.10.0/24',
      flag: { kind: 'lab', answers: ['10.10.10.20'], placeholder: 'NMAP{a.b.c.d}' },
    },
    {
      id: 'no-dns', xp: 15,
      title: ['Quiet mode', 'Αθόρυβη λειτουργία'],
      task: ['Repeat the ping sweep without any DNS lookups.', 'Επαναλάβετε τη σάρωση ping χωρίς καμία αναζήτηση DNS.'],
      hint: ['Add `-n`: `sudo nmap -sn -n 10.10.10.0/24`', 'Προσθέστε `-n`: `sudo nmap -sn -n 10.10.10.0/24`'],
      solution: ['Only addresses now. Skipping DNS is faster on big networks and leaves no trace in the target\'s DNS server logs.', 'Τώρα φαίνονται μόνο διευθύνσεις. Η παράλειψη του DNS είναι πιο γρήγορη σε μεγάλα δίκτυα και δεν αφήνει ίχνη στα αρχεία καταγραφής (logs) του διακομιστή DNS του στόχου.'],
      cmd: 'sudo nmap -sn -n 10.10.10.0/24',
      run: (r) => r.scan.ok && opts(r)?.discovery === 'sn' && !!opts(r)?.noDns && r.scan.upCount > 0,
    },
  ],
  codex: [
    { term: '-sL', detail: ['List targets and their DNS names; sends nothing to them.', 'Απαριθμεί τους στόχους και τα ονόματα DNS τους· δεν τους στέλνει τίποτα.'] },
    { term: '-sn', detail: ['Host discovery only. As root: ICMP echo, SYN 443, ACK 80, ICMP timestamp.', 'Μόνο ανίχνευση υπολογιστών. Ως διαχειριστής: ICMP echo, SYN 443, ACK 80, ICMP timestamp.'] },
    { term: '-Pn', detail: ['Skip discovery: treat every target as up.', 'Παράλειψη ανίχνευσης: κάθε στόχος θεωρείται ενεργός.'] },
    { term: '-PS445 · -PA80 · -PU53 · -PE', detail: ['Custom discovery probes: SYN, ACK, UDP to chosen ports; ICMP echo.', 'Δικά σας probes ανίχνευσης: SYN, ACK, UDP σε επιλεγμένες θύρες· ICMP echo.'] },
    { term: '-n', detail: ['Never resolve DNS names.', 'Καμία αναζήτηση ονομάτων DNS.'] },
  ],
};

export default m;
