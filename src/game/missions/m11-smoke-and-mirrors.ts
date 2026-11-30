import type { Mission } from '../types';
import { host, opts, SCANME } from '../check';

// Real output, captured on 2026-11-30 from Kali (Nmap 7.99) in VirtualBox with NAT networking.
// The VM's NAT engine answered the TCP probes itself; only the real connections (-sV, scripts) reached scanme.
const NAT_PORTS = `$ sudo nmap -n --reason -p 22,53,80,443,8080,9929,31337 scanme.nmap.org
Nmap scan report for scanme.nmap.org (45.33.32.156)
Host is up, received reset ttl 255 (0.096s latency).
PORT      STATE    SERVICE    REASON
22/tcp    open     ssh        syn-ack ttl 255
53/tcp    open     domain     syn-ack ttl 255
80/tcp    open     http       syn-ack ttl 255
443/tcp   open     https      syn-ack ttl 255
8080/tcp  open     http-proxy syn-ack ttl 255
9929/tcp  open     nping-echo syn-ack ttl 255
31337/tcp filtered Elite      no-response`;

const NAT_TRACE = `$ ping -c 3 scanme.nmap.org
64 bytes from scanme.nmap.org (45.33.32.156): icmp_seq=1 ttl=32 time=281 ms
$ sudo nmap -n -sn --traceroute -PS80 scanme.nmap.org
Host is up (0.097s latency).
TRACEROUTE (using port 80/tcp)
HOP RTT      ADDRESS
1   96.90 ms 45.33.32.156
$ sudo nmap -n -sA -p 22,80,443,9929,31337 scanme.nmap.org
Host is up (0.00025s latency).`;

const m: Mission = {
  id: 'smoke-and-mirrors',
  n: 11,
  codename: ['SMOKE AND MIRRORS', 'ΚΑΠΝΟΣ ΚΑΙ ΚΑΘΡΕΦΤΕΣ'],
  title: ['When the network lies, and how to lie to it', 'Όταν το δίκτυο λέει ψέματα, και πώς του λέτε ψέματα'],
  blurb: [
    'Spot a middlebox in your own scan, then try the evasion tricks of chapter 10 and see what a sensor makes of them.',
    'Εντοπίστε έναν διαμεσολαβητή στη δική σας σάρωση, δοκιμάστε τις τεχνικές παράκαμψης του κεφαλαίου 10 και δείτε τι καταλαβαίνει ένας αισθητήρας.',
  ],
  target: SCANME,
  briefing: [
    {
      title: ['More open ports than the book?', 'Περισσότερες ανοιχτές θύρες από το βιβλίο;'],
      body: [
        'The book lists four open TCP ports on scanme. Scan it from Kali inside **VirtualBox with NAT** and you may see six or more, with 53, 443 and 8080 "open" too. scanme did not change: something between you and it is answering.\n\nVirtualBox NAT, a corporate proxy or a firewall can complete the TCP handshake **on behalf of** the target. Your scan then maps that device, not scanme. A flag that asks "how many ports did you see?" would be wrong for half the class, so every answer here comes from reasoning or from the lab terminal.',
        'Το βιβλίο αναφέρει τέσσερις ανοιχτές θύρες TCP στο scanme. Σαρώστε τον από Kali μέσα σε **VirtualBox με NAT** και μπορεί να δείτε έξι ή περισσότερες, με τις 53, 443 και 8080 επίσης «ανοιχτές». Ο scanme δεν άλλαξε: κάτι ανάμεσα σε εσάς και σε αυτόν απαντά.\n\nΤο NAT του VirtualBox, ένας εταιρικός διαμεσολαβητής (proxy) ή ένα τείχος προστασίας μπορεί να ολοκληρώσει τη χειραψία TCP **για λογαριασμό** του στόχου. Τότε η σάρωσή σας χαρτογραφεί εκείνη τη συσκευή, όχι τον scanme. Μια σημαία «πόσες θύρες είδατε;» θα ήταν λάθος για τη μισή τάξη, γι’ αυτό κάθε απάντηση εδώ βγαίνει από συλλογισμό ή από το τερματικό του εργαστηρίου.',
      ],
      visual: {
        kind: 'output', text: NAT_PORTS,
        notes: [
          [2, ['ttl 255: no router has touched this reply', 'ttl 255: κανένας δρομολογητής δεν άγγιξε την απάντηση']],
          [5, ['53 and 443 are not open on the real scanme', 'οι 53 και 443 δεν είναι ανοιχτές στον πραγματικό scanme']],
          [8, ['8080: a proxy port answered by the NAT engine', '8080: θύρα διαμεσολαβητή, απαντά η μηχανή NAT']],
        ],
      },
    },
    {
      title: ['Three tell-tales', 'Τρία προδοτικά σημάδια'],
      body: [
        '- **TTL.** Linux starts its packets at 64 and every router takes one off. A reply that arrives with 255 left was sent by a device that starts at 255 and crossed no router at all.\n- **Distance.** ICMP still reaches the real scanme (ttl 32, 281 ms), but the ACK scan gets answers in a quarter of a millisecond. Light cannot cross an ocean and back that fast.\n- **Hops.** Traceroute should show more than a dozen routers to California. Here it shows one.\n\nOS detection agrees: it fingerprints the NAT engine, not Linux. Run `sudo nmap -O scanme.nmap.org` from a NAT VM and read the guesses.',
        '- **TTL.** Το Linux ξεκινά τα πακέτα του από 64 και κάθε δρομολογητής αφαιρεί ένα. Μια απάντηση που φτάνει με 255 την έστειλε συσκευή που ξεκινά από 255 και δεν πέρασε από κανέναν δρομολογητή.\n- **Απόσταση.** Το ICMP φτάνει ακόμη στον πραγματικό scanme (ttl 32, 281 ms), αλλά η σάρωση ACK παίρνει απαντήσεις σε ένα τέταρτο του χιλιοστού του δευτερολέπτου. Το φως δεν διασχίζει ωκεανό και επιστρέφει τόσο γρήγορα.\n- **Βήματα.** Το traceroute θα έπρεπε να δείχνει πάνω από δώδεκα δρομολογητές ως την Καλιφόρνια. Εδώ δείχνει έναν.\n\nΗ ανίχνευση λειτουργικού συμφωνεί: αποτυπώνει τη μηχανή NAT, όχι το Linux. Τρέξτε `sudo nmap -O scanme.nmap.org` από VM με NAT και διαβάστε τις εκτιμήσεις.',
      ],
      visual: {
        kind: 'output', text: NAT_TRACE,
        notes: [
          [1, ['ICMP passes through: the real host, far away', 'το ICMP περνά: ο πραγματικός υπολογιστής, μακριά']],
          [6, ['one hop to California?', 'ένα βήμα ως την Καλιφόρνια;']],
          [8, ['0.25 ms: answered inside your own machine', '0,25 ms: απάντησε μέσα στο δικό σας μηχάνημα']],
        ],
      },
    },
    {
      title: ['Evasion, and what the sensor sees', 'Παράκαμψη, και τι βλέπει ο αισθητήρας'],
      body: [
        'Chapter 10 options change how the probes look, not what they ask:\n- `-f` cuts each probe into 8-byte IP fragments (`-ff` 16); `--mtu` picks the size, always a multiple of 8, because the fragment offset counts in 8-byte units.\n- `-D RND:5,ME` sends every probe from five made-up addresses as well as yours.\n- `-g 53` sends from source port 53, which lazy firewalls trust because DNS replies use it.\n- `--badsum` sends a wrong TCP/UDP checksum: real hosts drop it, so any answer comes from a middlebox.\n\nSuricata reassembles fragments before it matches rules, logs every decoy as a source in `eve.json` (one of them is real), and its `flags:S` rules fire on decoys just the same.',
        'Οι επιλογές του κεφαλαίου 10 αλλάζουν την όψη των πακέτων, όχι το τι ρωτούν:\n- Το `-f` κόβει κάθε πακέτο σε θραύσματα IP των 8 byte (το `-ff` σε 16)· το `--mtu` ορίζει το μέγεθος, πάντα πολλαπλάσιο του 8, επειδή η μετατόπιση θραύσματος μετριέται σε μονάδες των 8 byte.\n- Το `-D RND:5,ME` στέλνει κάθε πακέτο από πέντε επινοημένες διευθύνσεις και από τη δική σας.\n- Το `-g 53` στέλνει από τη θύρα προέλευσης 53, που την εμπιστεύονται πρόχειρα τείχη επειδή από αυτήν έρχονται οι απαντήσεις DNS.\n- Το `--badsum` στέλνει λάθος άθροισμα ελέγχου TCP/UDP: οι πραγματικοί υπολογιστές το απορρίπτουν, άρα κάθε απάντηση έρχεται από διαμεσολαβητή.\n\nΤο Suricata επανασυναρμολογεί τα θραύσματα πριν ελέγξει τους κανόνες, καταγράφει κάθε δόλωμα ως πηγή στο `eve.json` (μία από αυτές είναι η πραγματική) και οι κανόνες `flags:S` χτυπούν το ίδιο και στα δολώματα.',
      ],
      visual: {
        kind: 'anatomy', cmd: 'sudo nmap -f -D RND:5,ME -g 53 -p 22,80 scanme.nmap.org',
        parts: [
          ['-f', ['8-byte IP fragments', 'θραύσματα IP των 8 byte']],
          ['-D', ['decoy sources', 'δολώματα ως πηγές']],
          ['RND:5,ME', ['five random addresses, then yours', 'πέντε τυχαίες διευθύνσεις, μετά η δική σας']],
          ['-g 53', ['source port 53, like DNS', 'θύρα προέλευσης 53, όπως το DNS']],
          ['-p 22,80', ['two ports keep it polite', 'δύο θύρες, για ευγένεια']],
        ],
      },
    },
  ],
  objectives: [
    {
      id: 'nat-hops', xp: 25,
      title: ['Count the routers', 'Μετρήστε τους δρομολογητές'],
      task: [
        'A reply in the first card arrived with **ttl 255**. The device that sent it starts at 255. How many routers did the reply cross?',
        'Μια απάντηση στην πρώτη κάρτα έφτασε με **ttl 255**. Η συσκευή που την έστειλε ξεκινά από 255. Από πόσους δρομολογητές πέρασε η απάντηση;',
      ],
      hint: ['Every router subtracts one. Start value minus value left.', 'Κάθε δρομολογητής αφαιρεί ένα. Αρχική τιμή μείον όση έμεινε.'],
      solution: [
        '**0**: 255 − 255. The answer was made on your side of the first router, so it cannot come from a host in California. In chapter 0 the same sum gave 64 − 50 = 14.',
        '**0**: 255 − 255. Η απάντηση φτιάχτηκε πριν από τον πρώτο δρομολογητή, άρα δεν μπορεί να ήρθε από υπολογιστή στην Καλιφόρνια. Στο κεφάλαιο 0 ο ίδιος υπολογισμός έδωσε 64 − 50 = 14.',
      ],
      cmd: 'sudo nmap --reason -p 22,80 scanme.nmap.org',
      flag: { kind: 'predict', answers: ['0', 'zero', 'none', 'no router', 'no routers', 'μηδέν', 'μηδεν', 'κανένας', 'κανενας'], placeholder: 'NMAP{n}' },
    },
    {
      id: 'who-answered', xp: 25,
      title: ['Who said yes?', 'Ποιος απάντησε «ναι»;'],
      task: [
        'So who completed those handshakes? Name the kind of device (the book calls it a *middlebox*; in a VM it is usually the NAT).',
        'Ποιος ολοκλήρωσε λοιπόν αυτές τις χειραψίες; Ονομάστε το είδος της συσκευής (το βιβλίο τη λέει *διαμεσολαβητή*· σε VM είναι συνήθως το NAT).',
      ],
      hint: ['It sits between you and the target, close to you, and speaks for the target.', 'Βρίσκεται ανάμεσα σε εσάς και τον στόχο, κοντά σας, και μιλά για λογαριασμό του.'],
      solution: [
        'A **middlebox**: VirtualBox NAT, a transparent proxy or a firewall near the scanner. Before you trust a scan, check ttl, latency and hops. If they make no sense for the distance, you are scanning the box in between.',
        'Ένας **διαμεσολαβητής** (middlebox): το NAT του VirtualBox, ένας διαφανής proxy ή ένα τείχος κοντά στον σαρωτή. Πριν εμπιστευτείτε μια σάρωση, ελέγξτε ttl, καθυστέρηση και βήματα. Αν δεν ταιριάζουν με την απόσταση, σαρώνετε τη συσκευή στη μέση.',
      ],
      cmd: 'sudo nmap --reason --traceroute -p 22,80 scanme.nmap.org',
      flag: {
        kind: 'predict', placeholder: 'NMAP{device}',
        answers: ['middlebox', 'a middlebox', 'nat', 'virtualbox nat', 'the nat', 'nat engine', 'proxy', 'transparent proxy', 'firewall', 'gateway',
          'διαμεσολαβητής', 'διαμεσολαβητης', 'ο διαμεσολαβητής', 'το nat', 'nat του virtualbox', 'τείχος προστασίας', 'πύλη'],
      },
    },
    {
      id: 'lwip', xp: 25,
      title: ['The fingerprint that is not Linux', 'Το αποτύπωμα που δεν είναι Linux'],
      task: [
        'Behind VirtualBox NAT, `-O` guesses "Oracle Virtualbox ... NAT bridge" and names a small TCP/IP library. Which one?',
        'Πίσω από το NAT του VirtualBox, το `-O` μαντεύει «Oracle Virtualbox ... NAT bridge» και ονομάζει μια μικρή βιβλιοθήκη TCP/IP. Ποια;',
      ],
      hint: [
        'Three lower-case letters and one capital: a "lightweight IP" stack, also in the book\'s glossary.',
        'Τρία πεζά και ένα κεφαλαίο: μια στοίβα «lightweight IP», που υπάρχει και στο γλωσσάριο του βιβλίου.',
      ],
      solution: [
        '**lwIP**. VirtualBox\'s NAT engine is built on it, so OS detection fingerprints the VM\'s own network code. The services (-sV) still reached scanme, but the OS guess is worthless (book ch. 7).',
        '**lwIP**. Η μηχανή NAT του VirtualBox βασίζεται σε αυτήν, άρα η ανίχνευση λειτουργικού αποτυπώνει τον κώδικα δικτύου της ίδιας της VM. Οι υπηρεσίες (-sV) έφτασαν στον scanme, αλλά η εκτίμηση λειτουργικού δεν αξίζει τίποτα (βιβλίο, κεφ. 7).',
      ],
      cmd: 'sudo nmap -O scanme.nmap.org',
      flag: { kind: 'recall', answers: ['lwIP', 'lwip nat', 'virtualbox lwip', 'oracle virtualbox lwip', 'lwip nat bridge'], placeholder: 'NMAP{name}' },
    },
    {
      id: 'documented', xp: 30,
      title: ['The real baseline', 'Η πραγματική αφετηρία'],
      task: [
        'Through a clean connection, which **four** TCP ports does the book document as open on scanme? Write them separated by commas.',
        'Μέσα από καθαρή σύνδεση, ποιες **τέσσερις** θύρες TCP τεκμηριώνει το βιβλίο ως ανοιχτές στον scanme; Γράψτε τις χωρισμένες με κόμμα.',
      ],
      hint: [
        'Book, chapter 1 (Appendix B). The lab terminal models the documented host: its default scan lists them.',
        'Βιβλίο, κεφάλαιο 1 (Παράρτημα Β). Το τερματικό του εργαστηρίου μοντελοποιεί τον τεκμηριωμένο υπολογιστή: η προεπιλεγμένη σάρωσή του τις δείχνει.',
      ],
      solution: [
        '**22, 80, 9929, 31337** (ssh, http, nping-echo, and tcpwrapped on 31337). Comparing your own scan with a known baseline is how you notice that something in between changed the picture.',
        '**22, 80, 9929, 31337** (ssh, http, nping-echo, και tcpwrapped στην 31337). Η σύγκριση της δικής σας σάρωσης με μια γνωστή αφετηρία είναι ο τρόπος να καταλάβετε ότι κάτι στη μέση άλλαξε την εικόνα.',
      ],
      cmd: 'nmap scanme.nmap.org',
      flag: {
        kind: 'recall', answers: ['22,80,9929,31337'], placeholder: 'NMAP{a,b,c,d}',
        // Any order, any separator: the set of four ports is what counts.
        validate: (s) => {
          const got = (s.replace(/^(?:nmap|flag)\{|\}$/gi, '').match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b);
          return got.join(',') === '22,80,9929,31337';
        },
      },
    },
    {
      id: 'fragment', xp: 30,
      title: ['Break it into pieces', 'Σπάστε το σε κομμάτια'],
      task: [
        'Send fragmented probes to ports 22 and 80 of scanme. Fragmentation needs raw packets.',
        'Στείλτε κατακερματισμένα πακέτα στις θύρες 22 και 80 του scanme. Ο κατακερματισμός χρειάζεται ακατέργαστα πακέτα.',
      ],
      hint: ['`-f`, a two-port list, and sudo in front.', '`-f`, λίστα δύο θυρών και sudo μπροστά.'],
      solution: [
        'Same result as without `-f`: fragments change the shape, not the question. Without sudo nmap quietly falls back to a connect scan and sends no fragments at all.',
        'Ίδιο αποτέλεσμα με χωρίς `-f`: τα θραύσματα αλλάζουν τη μορφή, όχι την ερώτηση. Χωρίς sudo το nmap γυρίζει σιωπηλά σε σάρωση σύνδεσης και δεν στέλνει καθόλου θραύσματα.',
      ],
      cmd: 'sudo nmap -f -p 22,80 scanme.nmap.org',
      run: (r) => !!host(r, SCANME) && (opts(r)?.frag ?? 0) > 0 && !!opts(r)?.privileged,
    },
    {
      id: 'mtu', xp: 20,
      title: ['Pick a size', 'Διαλέξτε μέγεθος'],
      task: ['`--mtu` must be a multiple of which number? Try `--mtu 10` in the terminal if you are unsure.', 'Το `--mtu` πρέπει να είναι πολλαπλάσιο ποιου αριθμού; Δοκιμάστε `--mtu 10` στο τερματικό αν δεν είστε σίγουροι.'],
      hint: ['The IP fragment offset field counts in units of this many bytes.', 'Το πεδίο μετατόπισης θραύσματος της IP μετρά σε μονάδες τόσων byte.'],
      solution: ['**8**. The fragment offset is stored in 8-byte units, so every fragment except the last must be a multiple of 8 bytes long.', '**8**. Η μετατόπιση θραύσματος αποθηκεύεται σε μονάδες των 8 byte, άρα κάθε θραύσμα εκτός από το τελευταίο έχει μήκος πολλαπλάσιο του 8.'],
      cmd: 'sudo nmap --mtu 16 -p 22,80 scanme.nmap.org',
      flag: { kind: 'recall', answers: ['8', 'eight', 'οκτώ', 'οχτώ'], placeholder: 'NMAP{n}' },
    },
    {
      id: 'decoys', xp: 25,
      title: ['Hide in a crowd', 'Κρυφτείτε στο πλήθος'],
      task: [
        'You run `sudo nmap -D RND:5,ME -p 22,80 <target>`. How many **different source addresses** will the defender\'s Suricata log for your probes?',
        'Τρέχετε `sudo nmap -D RND:5,ME -p 22,80 <στόχος>`. Πόσες **διαφορετικές διευθύνσεις προέλευσης** θα καταγράψει το Suricata του αμυνόμενου για τα πακέτα σας;',
      ],
      hint: ['Five random ones, plus one more where ME stands.', 'Πέντε τυχαίες, και μία ακόμη εκεί που γράφει ME.'],
      solution: [
        '**6**: five decoys and you. Nmap 7.99 on Kali sends each SYN six times, a few microseconds apart. The target answers each address, so the decoys\' real owners receive SYN/ACKs they never asked for, which is why you never use decoys outside a lab.',
        '**6**: πέντε δολώματα και εσείς. Το Nmap 7.99 στο Kali στέλνει κάθε SYN έξι φορές, με διαφορά λίγων μικροδευτερολέπτων. Ο στόχος απαντά σε κάθε διεύθυνση, οπότε οι πραγματικοί κάτοχοι των δολωμάτων δέχονται SYN/ACK που δεν ζήτησαν, γι’ αυτό δεν χρησιμοποιείτε ποτέ δολώματα έξω από εργαστήριο.',
      ],
      cmd: 'sudo nmap -D RND:5,ME -p 22,80 scanme.nmap.org',
      flag: { kind: 'predict', answers: ['6', 'six', 'έξι', 'εξι'], placeholder: 'NMAP{n}' },
    },
    {
      id: 'badsum', xp: 30,
      title: ['A broken checksum', 'Χαλασμένο άθροισμα ελέγχου'],
      task: [
        'In the lab terminal, run `sudo nmap --badsum -p 80 scanme.nmap.org`. What state does port 80 show?',
        'Στο τερματικό του εργαστηρίου, τρέξτε `sudo nmap --badsum -p 80 scanme.nmap.org`. Τι κατάσταση δείχνει η θύρα 80;',
      ],
      hint: ['A real TCP stack throws away a segment whose checksum is wrong, without answering.', 'Μια πραγματική στοίβα TCP πετά ένα τμήμα με λάθος άθροισμα ελέγχου χωρίς να απαντήσει.'],
      solution: [
        '**filtered**: scanme dropped every probe, so nothing came back. Run the same scan from a NAT VM and port 80 may still say open: then the reply came from the middlebox, which never checked the sum (book ch. 10).',
        '**filtered**: ο scanme απέρριψε κάθε πακέτο, άρα δεν ήρθε τίποτα πίσω. Τρέξτε την ίδια σάρωση από VM με NAT και η 80 μπορεί να δείχνει ακόμη open: τότε απάντησε ο διαμεσολαβητής, που δεν έλεγξε το άθροισμα (βιβλίο, κεφ. 10).',
      ],
      cmd: 'sudo nmap --badsum -p 80 scanme.nmap.org',
      flag: { kind: 'lab', answers: ['filtered'], placeholder: 'NMAP{state}' },
    },
  ],
  codex: [
    { term: 'ttl in --reason', detail: ['Start value minus routers crossed. Linux 64, Windows 128, many network devices 255.', 'Αρχική τιμή μείον δρομολογητές. Linux 64, Windows 128, πολλές δικτυακές συσκευές 255.'] },
    { term: '-f / --mtu N', detail: ['Fragment probes into 8-byte pieces, or N bytes (a multiple of 8). Root only.', 'Κατακερματισμός σε κομμάτια των 8 byte ή N byte (πολλαπλάσιο του 8). Μόνο με root.'] },
    { term: '-D RND:5,ME', detail: ['Five random decoy sources plus your own address. The IDS logs all six.', 'Πέντε τυχαία δολώματα και η δική σας διεύθυνση. Το IDS καταγράφει και τις έξι.'] },
    { term: '-g 53', detail: ['Send from source port 53. Catches firewalls that trust "DNS replies".', 'Αποστολή από τη θύρα προέλευσης 53. Ξεγελά τείχη που εμπιστεύονται τις «απαντήσεις DNS».'] },
    { term: '--badsum', detail: ['Wrong TCP/UDP checksum. Real hosts stay silent; a reply means a middlebox.', 'Λάθος άθροισμα ελέγχου. Οι πραγματικοί υπολογιστές σωπαίνουν· απάντηση σημαίνει διαμεσολαβητή.'] },
  ],
};

export default m;
