import type { Mission } from '../types';
import { sample } from '../sample';
import { host, opts, SCANME, stateOf } from '../check';

const XMAS_OUT = sample('sudo nmap -sX -p 22,80,443 scanme.nmap.org');

const FILES = '10.10.10.20';

const m: Mission = {
  id: 'silent-running',
  n: 4,
  codename: ['SILENT RUNNING', 'ΑΘΟΡΥΒΗ ΠΟΡΕΙΑ'],
  title: ['Scan techniques', 'Τεχνικές σάρωσης'],
  blurb: ['SYN, connect, UDP, ACK and Xmas: each probe asks a different question and gets a different kind of answer.', 'SYN, connect, UDP, ACK και Xmas: κάθε probe κάνει άλλη ερώτηση και παίρνει άλλο είδος απάντησης.'],
  target: SCANME,
  briefing: [
    {
      title: ['Half-open: the SYN scan', 'Μισάνοιχτη: η σάρωση SYN'],
      body: [
        '`-sS` sends a SYN, reads the reply, and answers a SYN/ACK with a **RST** instead of completing the handshake. No connection is ever set up, so the application behind the port never sees one.\n\nIt needs **root**: Nmap crafts the packets itself instead of asking the operating system to connect. Run as root, it is Nmap\'s default.',
        'Το `-sS` στέλνει SYN, διαβάζει την απάντηση και απαντά σε ένα SYN/ACK με **RST** αντί να ολοκληρώσει τη χειραψία. Δεν στήνεται ποτέ σύνδεση, οπότε η εφαρμογή πίσω από τη θύρα δεν βλέπει τίποτα.\n\nΧρειάζεται **δικαιώματα διαχειριστή (root)**: το Nmap φτιάχνει μόνο του τα πακέτα αντί να ζητήσει από το λειτουργικό σύστημα να συνδεθεί. Όταν τρέχει ως root, είναι η προεπιλογή του Nmap.',
      ],
      visual: { kind: 'handshake', tech: 'sS', state: 'open' },
    },
    {
      title: ['Full handshake: the connect scan', 'Πλήρης χειραψία: η σάρωση connect'],
      body: [
        '`-sT` asks the operating system to open a real connection, like any program would. It works **without root**, which is why plain `nmap` uses it, but it completes the handshake and the service may log your visit.\n\nYou can tell them apart in the output: closed ports show `(reset)` after a SYN scan and `(conn-refused)` after a connect scan.',
        'Το `-sT` ζητά από το λειτουργικό σύστημα να ανοίξει μια πραγματική σύνδεση, όπως θα έκανε κάθε πρόγραμμα. Δουλεύει **χωρίς root**, γι’ αυτό το χρησιμοποιεί το σκέτο `nmap`, αλλά ολοκληρώνει τη χειραψία και η υπηρεσία μπορεί να καταγράψει την επίσκεψή σας.\n\nΤις ξεχωρίζετε στην έξοδο: οι κλειστές θύρες γράφουν `(reset)` μετά από σάρωση SYN και `(conn-refused)` μετά από σάρωση connect.',
      ],
      visual: { kind: 'handshake', tech: 'sT', state: 'open' },
    },
    {
      title: ['UDP: the slow lane', 'UDP: η αργή λωρίδα'],
      body: [
        'UDP has no handshake. `-sU` sends a datagram: a service reply means **open**; an ICMP *port unreachable* means **closed**; silence means **open|filtered**.\n\nLinux sends at most about **one** port-unreachable message per second, so every closed UDP port costs a second. A full UDP scan of scanme would take some 17 minutes. Always give `-sU` a short port list.',
        'Το UDP δεν έχει χειραψία. Το `-sU` στέλνει ένα αυτοδύναμο πακέτο (datagram): απάντηση της υπηρεσίας σημαίνει **open**· μήνυμα ICMP *port unreachable* σημαίνει **closed**· σιωπή σημαίνει **open|filtered**.\n\nΤο Linux στέλνει το πολύ περίπου **ένα** μήνυμα port unreachable το δευτερόλεπτο, οπότε κάθε κλειστή θύρα UDP κοστίζει ένα δευτερόλεπτο. Μια πλήρης σάρωση UDP του scanme θα κρατούσε περίπου 17 λεπτά. Δίνετε πάντα στο `-sU` μια σύντομη λίστα θυρών.',
      ],
      visual: { kind: 'handshake', tech: 'sU', state: 'closed' },
    },
    {
      title: ['ACK: mapping the firewall', 'ACK: χαρτογράφηση του firewall'],
      body: [
        '`-sA` sends a lone ACK, as if a connection already existed. Any host answers that with a RST whether the port is open or closed, so ACK cannot find open ports.\n\nWhat it shows is the **firewall**: a RST means the packet got through (**unfiltered**), silence means a rule dropped it (**filtered**). A stateful firewall drops every unexpected ACK, so behind one everything looks filtered.',
        'Το `-sA` στέλνει ένα σκέτο ACK, σαν να υπήρχε ήδη σύνδεση. Κάθε υπολογιστής απαντά σε αυτό με RST είτε η θύρα είναι ανοιχτή είτε κλειστή, οπότε το ACK δεν βρίσκει ανοιχτές θύρες.\n\nΑυτό που δείχνει είναι το **firewall**: RST σημαίνει ότι το πακέτο πέρασε (**unfiltered**), σιωπή σημαίνει ότι το απέρριψε κάποιος κανόνας (**filtered**). Ένα firewall με κατάσταση (stateful) απορρίπτει κάθε απρόσμενο ACK, άρα πίσω του όλα φαίνονται filtered.',
      ],
      visual: { kind: 'handshake', tech: 'sA', state: 'open' },
    },
    {
      title: ['FIN, NULL and Xmas', 'FIN, NULL και Xmas'],
      body: [
        'These send packets no normal connection would: only FIN (`-sF`), no flags at all (`-sN`), or FIN+PSH+URG lit up "like a Christmas tree" (`-sX`). By the TCP standard (RFC 793), a **closed** port answers with RST and an **open** one stays silent, so Nmap reports open ports as **open|filtered**.\n\n**Windows** ignores that rule and resets every such packet, so on Windows every port looks **closed**, even the open ones.',
        'Αυτές στέλνουν πακέτα που καμία κανονική σύνδεση δεν θα έστελνε: μόνο FIN (`-sF`), καμία σημαία (flag) (`-sN`), ή FIN+PSH+URG αναμμένα «σαν χριστουγεννιάτικο δέντρο» (`-sX`). Σύμφωνα με το πρότυπο TCP (RFC 793), μια **κλειστή** θύρα απαντά με RST και μια **ανοιχτή** μένει σιωπηλή, οπότε το Nmap αναφέρει τις ανοιχτές ως **open|filtered**.\n\nΤα **Windows** αγνοούν αυτόν τον κανόνα και απαντούν με reset σε κάθε τέτοιο πακέτο, έτσι στα Windows κάθε θύρα φαίνεται **closed**, ακόμη και οι ανοιχτές.',
      ],
      visual: { kind: 'handshake', tech: 'sX', state: 'closed' },
    },
    {
      title: ['Xmas against Linux', 'Xmas απέναντι σε Linux'],
      body: [
        'scanme follows the standard: its open ports 22 and 80 stay silent (**open|filtered**) and the closed port 443 answers with RST.',
        'Το scanme ακολουθεί το πρότυπο: οι ανοιχτές θύρες 22 και 80 μένουν σιωπηλές (**open|filtered**) και η κλειστή θύρα 443 απαντά με RST.',
      ],
      visual: {
        kind: 'output', text: XMAS_OUT,
        notes: [
          [5, ['silence: open, or a firewall', 'σιωπή: ανοιχτή, ή firewall']],
          [7, ['RST: definitely closed', 'RST: σίγουρα κλειστή']],
        ],
      },
    },
  ],
  objectives: [
    {
      id: 'no-root', xp: 15,
      title: ['Hit the wall', 'Χτυπήστε στον τοίχο'],
      task: ['Try a SYN scan **without** sudo: `nmap -sS scanme.nmap.org`. Read the error.', 'Δοκιμάστε σάρωση SYN **χωρίς** sudo: `nmap -sS scanme.nmap.org`. Διαβάστε το σφάλμα.'],
      hint: ['Leave out sudo on purpose.', 'Παραλείψτε επίτηδες το sudo.'],
      solution: ['"You requested a scan type which requires root privileges. QUITTING!" Crafting raw packets needs root; ordinary users can only use -sT.', '«You requested a scan type which requires root privileges. QUITTING!» Η κατασκευή ακατέργαστων πακέτων θέλει root· οι απλοί χρήστες έχουν μόνο το -sT.'],
      cmd: 'nmap -sS scanme.nmap.org',
      run: (r) => !r.scan.ok && /root privileges/.test(r.scan.error ?? '') && !!opts(r)?.techniques.includes('sS'),
    },
    {
      id: 'syn-teardown', xp: 25,
      title: ["Half a handshake", "Μισή χειραψία"],
      task: ["In a SYN scan the target answers SYN/ACK. Which packet does your machine send back, so the handshake never completes?", "Σε σάρωση SYN ο στόχος απαντά SYN/ACK. Ποιο πακέτο στέλνει πίσω ο υπολογιστής σας, ώστε η χειραψία να μην ολοκληρωθεί ποτέ;"],
      hint: ["Not the ACK that would finish the handshake, but the one that tears it down.", "Όχι το ACK που θα ολοκλήρωνε τη χειραψία, αλλά αυτό που τη διακόπτει."],
      solution: ["**RST**. On Linux your kernel sends it: Nmap built the SYN itself, so the operating system never opened that connection and resets it. No connection is ever set up, so the application behind the port never sees one: the reason SYN scanning is called half-open. The packets are still visible to an IDS, as Operation 9 shows.", "**RST**. Στο Linux το στέλνει ο πυρήνας σας: το Nmap έφτιαξε μόνο του το SYN, άρα το λειτουργικό δεν άνοιξε ποτέ αυτή τη σύνδεση και την επαναφέρει. Δεν στήνεται ποτέ σύνδεση, οπότε η εφαρμογή πίσω από τη θύρα δεν βλέπει τίποτα: γι’ αυτό η σάρωση SYN λέγεται μισάνοιχτη. Τα πακέτα όμως φαίνονται σε ένα σύστημα ανίχνευσης εισβολών (IDS), όπως δείχνει η επιχείρηση 9."],
      cmd: "sudo nmap -sS scanme.nmap.org",
      flag: { kind: 'recall', answers: ["RST", "reset"], placeholder: "NMAP{FLAG}" },
    },
    {
      id: 'udp', xp: 30,
      title: ['Time check', 'Έλεγχος ώρας'],
      task: ['As root, UDP-scan only port 123 of scanme.nmap.org and find it **open**.', 'Ως root, σαρώστε με UDP μόνο τη θύρα 123 του scanme.nmap.org και βρείτε την **ανοιχτή**.'],
      hint: ['Two options matter: the UDP scan type and a one-port list. Raw UDP needs root.', 'Μετράνε δύο επιλογές: ο τύπος σάρωσης UDP και μια λίστα με μία θύρα. Το ωμό UDP χρειάζεται root.'],
      solution: ['The service answered Nmap\'s request, so the port is open, not just open|filtered. One port takes under a second; all 1,000 would take about 17 minutes.', 'Η υπηρεσία απάντησε στο αίτημα του Nmap, άρα η θύρα είναι open και όχι απλώς open|filtered. Μία θύρα θέλει λιγότερο από ένα δευτερόλεπτο· και οι 1.000 θα ήθελαν περίπου 17 λεπτά.'],
      cmd: 'sudo nmap -sU -p 123 scanme.nmap.org',
      run: (r) => stateOf(host(r, SCANME), 123, 'udp') === 'open',
    },
    {
      id: 'udp-silence', xp: 25,
      title: ["The sound of silence", "Ο ήχος της σιωπής"],
      task: ["Predict it: a UDP probe gets **no reply at all**, not even ICMP. Which state does Nmap report?", "Προβλέψτε: ένα πακέτο UDP δεν παίρνει **καμία απάντηση**, ούτε καν ICMP. Ποια κατάσταση αναφέρει το Nmap;"],
      hint: ["An open UDP service often ignores a probe it does not understand, and a firewall that drops it looks exactly the same.", "Μια ανοιχτή υπηρεσία UDP συχνά αγνοεί ένα πακέτο που δεν καταλαβαίνει, και ένα τείχος που το απορρίπτει φαίνεται ακριβώς ίδιο."],
      solution: ["**open|filtered**: Nmap cannot tell an open, silent service from a firewall. Version detection (`-sV`) sends real protocol payloads to break the tie.", "**open|filtered**: το Nmap δεν μπορεί να ξεχωρίσει μια ανοιχτή σιωπηλή υπηρεσία από ένα τείχος. Η ανίχνευση εκδόσεων (`-sV`) στέλνει πραγματικά μηνύματα του πρωτοκόλλου για να λύσει το δίλημμα."],
      cmd: "sudo nmap -sU -p 161 10.10.10.66",
      flag: { kind: 'predict', answers: ["open|filtered", "open filtered", "open/filtered"], placeholder: "NMAP{state}" },
    },
    {
      id: 'ack', xp: 25,
      title: ['Map the firewall', 'Χαρτογραφήστε το firewall'],
      task: ['Run an ACK scan as root against the gateway `10.10.10.1`.', 'Τρέξτε σάρωση ACK ως root στην πύλη `10.10.10.1`.'],
      hint: ['The ACK scan\'s option is -s plus the first letter of ACK.', 'Η επιλογή της σάρωσης ACK είναι το -s μαζί με το πρώτο γράμμα του ACK.'],
      solution: ['997 ports stay silent (filtered); a few answer RST (unfiltered). That split is the firewall\'s rule set.', '997 θύρες μένουν σιωπηλές (filtered)· λίγες απαντούν RST (unfiltered). Αυτός ο διαχωρισμός είναι οι κανόνες του firewall.'],
      cmd: 'sudo nmap -sA 10.10.10.1',
      run: (r) => !!host(r, '10.10.10.1') && !!opts(r)?.techniques.includes('sA'),
    },
    {
      id: 'ack-count', xp: 25,
      title: ['Holes in the wall', 'Τρύπες στον τοίχο'],
      task: ['How many ports does the gateway\'s firewall let through (**unfiltered**)?', 'Πόσες θύρες αφήνει να περάσουν το firewall της πύλης (**unfiltered**);'],
      hint: ['Count the unfiltered rows.', 'Μετρήστε τις γραμμές unfiltered.'],
      solution: ['**3**: 53, 80 and 443. Note that 443 is unfiltered yet closed in a SYN scan: the firewall allows it, nothing listens.', '**3**: 53, 80 και 443. Προσέξτε ότι η 443 είναι unfiltered αλλά closed στη σάρωση SYN: το firewall την επιτρέπει, απλώς δεν ακούει τίποτα.'],
      cmd: 'sudo nmap -sA 10.10.10.1',
      flag: { kind: 'lab', answers: ['3'], format: 'number', placeholder: 'NMAP{n}' },
    },
    {
      id: 'xmas-flags', xp: 25,
      title: ["Lit like a tree", "Αναμμένο σαν δέντρο"],
      task: ["Which **three** TCP flags does an Xmas scan (`-sX`) set?", "Ποιες **τρεις** σημαίες TCP ανάβει μια σάρωση Xmas (`-sX`);"],
      hint: ["FIN is one of them; the other two are \"push\" and \"urgent\".", "Η FIN είναι μία· οι άλλες δύο είναι το «push» και το «urgent»."],
      solution: ["**FIN, PSH, URG**, lit \"like a Christmas tree\". No normal connection sends that combination, so by RFC 793 a closed port answers RST and an open one stays silent.", "**FIN, PSH, URG**, αναμμένες «σαν χριστουγεννιάτικο δέντρο». Καμία κανονική σύνδεση δεν στέλνει αυτόν τον συνδυασμό, οπότε κατά το RFC 793 μια κλειστή θύρα απαντά RST και μια ανοιχτή μένει σιωπηλή."],
      cmd: "sudo nmap -sX -p 22,80,443 scanme.nmap.org",
      flag: { kind: 'recall', answers: ["FIN PSH URG"], validate: (s) => { const t = s.replace(/^(?:nmap|flag)\{|\}$/gi, '').toLowerCase().split(/[\s,/+|]+/).filter(Boolean); return t.length === 3 && ['fin', 'psh', 'urg'].every((f) => t.includes(f)); }, placeholder: "NMAP{FLAG FLAG FLAG}" },
    },
    {
      id: 'xmas', xp: 35,
      title: ['Windows lies at Christmas', 'Τα Windows λένε ψέματα τα Χριστούγεννα'],
      task: ['Xmas-scan the Windows host `10.10.10.20` (it ignores ping, so add `-Pn`). What state does port **445** show?', 'Σαρώστε με Xmas τον υπολογιστή Windows `10.10.10.20` (αγνοεί το ping, οπότε προσθέστε `-Pn`). Σε ποια κατάσταση εμφανίζεται η θύρα **445**;'],
      hint: ['Windows ignores RFC 793 and answers these odd packets with RST on every port. What does Nmap call a port that sends RST?', 'Τα Windows αγνοούν το RFC 793 και απαντούν σε αυτά τα παράξενα πακέτα με RST σε κάθε θύρα. Πώς λέει το Nmap μια θύρα που στέλνει RST;'],
      solution: ['**closed**, although 445 is open (mission 3 found it with a SYN probe). Windows resets every Xmas packet, breaking RFC 793; when Xmas shows only closed ports on a host that has services, suspect Windows.', '**closed**, παρότι η 445 είναι ανοιχτή (η αποστολή 3 τη βρήκε με probe SYN). Τα Windows απαντούν με reset σε κάθε πακέτο Xmas, παραβιάζοντας το RFC 793· όταν το Xmas δείχνει μόνο κλειστές θύρες σε υπολογιστή που έχει υπηρεσίες, υποψιαστείτε Windows.'],
      cmd: `sudo nmap -sX -Pn ${FILES}`,
      flag: { kind: 'lab', answers: ['closed'], placeholder: 'NMAP{state}' },
    },
  ],
  codex: [
    { term: '-sS', detail: ['SYN (half-open) scan. Needs root; default when root.', 'Σάρωση SYN (μισάνοιχτη). Θέλει root· προεπιλογή όταν είστε root.'] },
    { term: '-sT', detail: ['Connect scan: full handshake, no root needed; default otherwise.', 'Σάρωση connect: πλήρης χειραψία, χωρίς root· η προεπιλογή διαφορετικά.'] },
    { term: '-sU', detail: ['UDP scan. Slow: ~1 s per closed port on Linux. Use a short -p list.', 'Σάρωση UDP. Αργή: ~1 δευτ. ανά κλειστή θύρα στο Linux. Χρησιμοποιήστε σύντομη λίστα -p.'] },
    { term: '-sA', detail: ['ACK scan: unfiltered vs filtered. Maps firewall rules, not open ports.', 'Σάρωση ACK: unfiltered ή filtered. Χαρτογραφεί κανόνες firewall, όχι ανοιχτές θύρες.'] },
    { term: '-sF · -sN · -sX', detail: ['FIN / NULL / Xmas: RST = closed, silence = open|filtered. Windows answers closed to all.', 'FIN / NULL / Xmas: RST = closed, σιωπή = open|filtered. Τα Windows απαντούν closed σε όλες.'] },
  ],
};

export default m;
