import type { Mission } from '../types';
import { blueSample, noteAt } from '../../blue/sample';
import { flagsMatch } from '../../blue/suricata';
import { NSE_UA } from '../../blue/traffic';

// Every objective's `cmd` may hold several shell lines (one per line). Tests run
// them in order on a fresh shell and check the objective against the last one.

const SYN_RULE = 'alert tcp $EXTERNAL_NET any -> $HOME_NET any (msg:"LOCAL SYN scan"; flags:S,CE; detection_filter:track by_src, count 20, seconds 10; classtype:attempted-recon; sid:1000001; rev:1;)';

const TCPDUMP = blueSample(['sudo nmap -sS -p 22,23 10.10.10.10', 'tcpdump -nn -r capture.pcap'], { keep: (l) => /10\.10\.10\.10\.(22|23)\b|\.(22|23) >|10\.10\.10\.10\.(22|23):/.test(l) && !/ICMP/.test(l) });
const FAST = blueSample(['sudo cp reference.rules local.rules', 'sudo nmap -sX -p 22,80,443 10.10.10.10', 'cat fast.log'], { max: 3 });
const EVE = blueSample(['sudo cp reference.rules local.rules', 'sudo nmap -sC -p 80 10.10.10.10', "jq 'select(.alert.signature_id==1000007)' eve.json"]);
const SYN_LINES = ['sudo cp reference.rules local.rules', 'sudo nmap -sS 10.10.10.10'];
const SYNS = blueSample([...SYN_LINES, 'tcpdump -nn -r capture.pcap | grep -c "Flags [S],"']);
const HITS = blueSample([...SYN_LINES, 'grep -c "SYN port scan" fast.log']);
const THRESH = `$ sudo nmap -sS 10.10.10.10
$ tcpdump -nn -r capture.pcap | grep -c "Flags [S],"
${SYNS}
$ grep -c "SYN port scan" fast.log
${HITS}`;
const BAD = blueSample([`echo 'alert tcp any any -> $HOME_NET any (msg:"Xmas"; flags:FPX; sid:1000003; rev:1;)' >> local.rules`, 'sudo suricata -T -S local.rules']);

const m: Mission = {
  id: 'blue-shift',
  n: 9,
  side: 'blue',
  codename: ['BLUE SHIFT', 'ΜΠΛΕ ΒΑΡΔΙΑ'],
  title: ['Suricata sees your scans', 'Το Suricata βλέπει τις σαρώσεις σας'],
  blurb: ['Switch sides: write Suricata rules that catch every scan you learned, and read the logs they produce.', 'Αλλάξτε πλευρά: γράψτε κανόνες Suricata που πιάνουν κάθε σάρωση που μάθατε και διαβάστε τα αρχεία καταγραφής τους.'],
  target: '10.10.10.0/24',
  briefing: [
    {
      title: ['The other side of the wire', 'Η άλλη άκρη του καλωδίου'],
      body: [
        'A sensor running **Suricata** sits in front of the training range and copies every packet that crosses into `10.10.10.0/24`. It compares each one with its **rules** and, when one matches, writes an **alert** to `/var/log/suricata/eve.json` and `fast.log`.\n\nThe terminal is now the defender\'s console. You still launch scans from it, because the best way to learn detection is to watch your own scan through the sensor. Every scan of the range is saved as `capture.pcap`: read it with `tcpdump -nn -r capture.pcap`.',
        'Ένας αισθητήρας με **Suricata** κάθεται μπροστά στο δίκτυο εκπαίδευσης και αντιγράφει κάθε πακέτο που μπαίνει στο `10.10.10.0/24`. Το συγκρίνει με τους **κανόνες** (rules) του και, όταν κάποιος ταιριάξει, γράφει μια **ειδοποίηση** (alert) στα `/var/log/suricata/eve.json` και `fast.log`.\n\nΤο τερματικό είναι πλέον η κονσόλα του αμυνόμενου. Συνεχίζετε να ξεκινάτε σαρώσεις από εδώ, γιατί ο καλύτερος τρόπος να μάθετε την ανίχνευση είναι να βλέπετε τη δική σας σάρωση μέσα από τον αισθητήρα. Κάθε σάρωση του δικτύου αποθηκεύεται ως `capture.pcap`: διαβάστε τη με `tcpdump -nn -r capture.pcap`.',
      ],
      visual: {
        kind: 'output', text: TCPDUMP,
        notes: [
          noteAt(TCPDUMP, /\.22: Flags \[S\]/, ['your SYN to an open port', 'το SYN σας σε ανοιχτή θύρα']),
          noteAt(TCPDUMP, /10\.10\.10\.10\.22 > .*Flags \[S\.\]/, ['SYN/ACK: port 22 is open', 'SYN/ACK: η θύρα 22 είναι ανοιχτή']),
          noteAt(TCPDUMP, /> 10\.10\.10\.10\.22: Flags \[R\]/, ['Nmap resets instead of finishing the handshake', 'το Nmap στέλνει reset αντί να ολοκληρώσει τη χειραψία']),
          noteAt(TCPDUMP, /10\.10\.10\.10\.23 > .*Flags \[R\.\]/, ['RST/ACK: port 23 is closed', 'RST/ACK: η θύρα 23 είναι κλειστή']),
        ],
      },
    },
    {
      title: ['Anatomy of a rule', 'Ανατομία ενός κανόνα'],
      body: [
        'A rule is one line: an **action**, a **header** that says which packets it looks at, and **options** in brackets that say what to look for.\n\n- `alert` logs; `drop` also blocks when Suricata runs inline (IPS); `pass` silences other rules\n- the header reads like a sentence: TCP from outside, any port, to our network, any port\n- every rule needs a unique `sid` (local rules use 1000000 and up) and a `rev` you raise each time you edit it\n\nCheck your file before you trust it: `sudo suricata -T -S local.rules`.',
        'Ένας κανόνας είναι μία γραμμή: μια **ενέργεια** (action), μια **κεφαλίδα** (header) που λέει ποια πακέτα εξετάζει και **επιλογές** (options) σε παρένθεση που λένε τι να ψάξει.\n\n- το `alert` καταγράφει· το `drop` επιπλέον μπλοκάρει όταν το Suricata λειτουργεί εν σειρά (IPS)· το `pass` σωπαίνει τους άλλους κανόνες\n- η κεφαλίδα διαβάζεται σαν πρόταση: TCP από έξω, οποιαδήποτε θύρα, προς το δίκτυό μας, οποιαδήποτε θύρα\n- κάθε κανόνας χρειάζεται μοναδικό `sid` (οι τοπικοί κανόνες ξεκινούν από 1000000) και ένα `rev` που αυξάνετε σε κάθε αλλαγή\n\nΕλέγξτε το αρχείο σας πριν το εμπιστευτείτε: `sudo suricata -T -S local.rules`.',
      ],
      visual: {
        kind: 'anatomy', cmd: SYN_RULE,
        parts: [
          ['alert', ['action: what to do on a match', 'ενέργεια: τι γίνεται όταν ταιριάξει']],
          ['tcp', ['protocol', 'πρωτόκολλο']],
          ['$EXTERNAL_NET any -> $HOME_NET any', ['header: from outside to our network, any ports', 'κεφαλίδα: από έξω προς το δίκτυό μας, κάθε θύρα']],
          ['msg:"LOCAL SYN scan";', ['the text the alert will carry', 'το κείμενο της ειδοποίησης']],
          ['flags:S,CE;', ['only SYN set (ECN bits ignored)', 'μόνο SYN (αγνοούνται τα bit ECN)']],
          ['detection_filter:track by_src, count 20, seconds 10;', ['alert only after 20 hits from one source in 10 s', 'ειδοποίηση μόνο μετά από 20 ταιριάσματα από μία πηγή σε 10 δευτ.']],
          ['sid:1000001; rev:1;', ['unique id and revision', 'μοναδικό αναγνωριστικό και έκδοση']],
        ],
      },
    },
    {
      title: ['Matching TCP flags', 'Ταίριασμα σημαιών TCP'],
      body: [
        'Each scan technique has a flag signature, and the `flags` keyword matches it: `S` is a bare SYN, `FPU` is the Xmas scan (the order of the letters does not matter), `F` is a lone FIN, and `0` means no flags at all, the NULL scan.\n\nModifiers widen the match: `+` means "these and maybe others", `*` means "any of these", `!` means "not these". A mask after a comma ignores bits, as in `flags:S,CE`, so a SYN that also carries ECN bits still counts.',
        'Κάθε τεχνική σάρωσης έχει υπογραφή σημαιών (flags) και η λέξη-κλειδί `flags` την ταιριάζει: `S` είναι σκέτο SYN, `FPU` η σάρωση Xmas (η σειρά των γραμμάτων δεν έχει σημασία), `F` ένα μοναχικό FIN και `0` καμία σημαία, δηλαδή η σάρωση NULL.\n\nΟι τροποποιητές διευρύνουν το ταίριασμα: `+` σημαίνει «αυτές και ίσως άλλες», `*` «οποιαδήποτε από αυτές», `!` «όχι αυτές». Μια μάσκα μετά από κόμμα αγνοεί bit, όπως στο `flags:S,CE`, ώστε να μετρά και ένα SYN με bit ECN.',
      ],
      visual: {
        kind: 'output', text: BAD,
        notes: [
          noteAt(BAD, /invalid flag/, ['X is not a TCP flag: suricata -T names the problem', 'το X δεν είναι σημαία TCP: το suricata -T ονομάζει το πρόβλημα']),
          noteAt(BAD, /at line/, ['and the line it is on', 'και τη γραμμή όπου βρίσκεται']),
          noteAt(BAD, /Loading signatures failed/, ['a broken file loads nothing: test first', 'ένα χαλασμένο αρχείο δεν φορτώνεται: ελέγχετε πρώτα']),
        ],
      },
    },
    {
      title: ['Thresholds: one packet or a pattern?', 'Κατώφλια: ένα πακέτο ή ένα μοτίβο;'],
      body: [
        'A single SYN is ordinary: every web visit starts with one. A **scan** is a pattern, many SYNs from one source to many ports. `detection_filter:track by_src, count 20, seconds 10` fires only after the 20th match from the same source within 10 seconds, and then on every match after it.\n\n`threshold` does the opposite job, it rate-limits noisy rules: `type limit` logs at most N per window, `type threshold` logs every Nth, `type both` logs once when N is reached. An Xmas or NULL packet never happens in real traffic, so those rules need no counting at all.',
        'Ένα μεμονωμένο SYN είναι συνηθισμένο: κάθε επίσκεψη σε ιστοσελίδα ξεκινά με ένα. Μια **σάρωση** είναι μοτίβο, πολλά SYN από μία πηγή σε πολλές θύρες. Το `detection_filter:track by_src, count 20, seconds 10` ενεργοποιείται μόνο μετά το 20ό ταίριασμα από την ίδια πηγή μέσα σε 10 δευτερόλεπτα, και από εκεί και πέρα σε κάθε ταίριασμα.\n\nΤο `threshold` κάνει την αντίθετη δουλειά, περιορίζει θορυβώδεις κανόνες: `type limit` καταγράφει το πολύ N ανά παράθυρο, `type threshold` κάθε N-οστό, `type both` μία φορά όταν φτάσει το N. Ένα πακέτο Xmas ή NULL δεν εμφανίζεται ποτέ σε κανονική κίνηση, οπότε αυτοί οι κανόνες δεν χρειάζονται μέτρημα.',
      ],
      visual: {
        kind: 'output', text: THRESH,
        notes: [
          [2, ['SYNs the sensor saw from one source', 'SYN που είδε ο αισθητήρας από μία πηγή']],
          [4, ['alerts: the first 20 stayed quiet', 'ειδοποιήσεις: τα πρώτα 20 πέρασαν αθόρυβα']],
        ],
      },
    },
    {
      title: ['fast.log and eve.json', 'fast.log και eve.json'],
      body: [
        '`fast.log` is one line per alert, for people: time, `[gid:sid:rev]`, the message, classification, priority, protocol and the two endpoints.\n\n`eve.json` is one JSON object per line, for machines: SIEMs ingest it, and `jq` pulls fields out of it, for example `jq -r \'.src_ip\' eve.json | sort | uniq -c` to count alerts per source. HTTP alerts carry the request too, including the User-Agent that gives the Nmap Scripting Engine away.',
        'Το `fast.log` έχει μία γραμμή ανά ειδοποίηση, για ανθρώπους: ώρα, `[gid:sid:rev]`, μήνυμα, κατηγορία, προτεραιότητα, πρωτόκολλο και τα δύο άκρα.\n\nΤο `eve.json` έχει ένα αντικείμενο JSON ανά γραμμή, για μηχανές: το διαβάζουν τα SIEM, και το `jq` βγάζει πεδία από αυτό, για παράδειγμα `jq -r \'.src_ip\' eve.json | sort | uniq -c` για να μετρήσετε ειδοποιήσεις ανά πηγή. Οι ειδοποιήσεις HTTP περιέχουν και το αίτημα, μαζί με το User-Agent που προδίδει τη μηχανή σεναρίων του Nmap.',
      ],
      visual: {
        kind: 'output', text: `${FAST}\n\n${EVE}`,
        notes: [
          noteAt(FAST, /\[1:1000003:1\]/, ['[gid:sid:rev] and the rule message', '[gid:sid:rev] και το μήνυμα του κανόνα']),
          noteAt(`${FAST}\n\n${EVE}`, /"src_ip"/, ['who sent the packet', 'ποιος έστειλε το πακέτο']),
          noteAt(`${FAST}\n\n${EVE}`, /"signature_id"/, ['the rule that fired', 'ο κανόνας που ενεργοποιήθηκε']),
          noteAt(`${FAST}\n\n${EVE}`, /http_user_agent/, ['NSE names itself', 'το NSE αυτοσυστήνεται']),
        ],
      },
    },
  ],
  objectives: [
    {
      id: 'validate', xp: 20,
      title: ['Test before you trust', 'Ελέγξτε πριν εμπιστευτείτε'],
      task: ['Check the starter rule file the way Suricata does.', 'Ελέγξτε το αρχικό αρχείο κανόνων όπως το κάνει το Suricata.'],
      hint: ['Suricata has a test mode: a capital T, plus -S for the rule file.', 'Το Suricata έχει λειτουργία ελέγχου: κεφαλαίο T, μαζί με -S για το αρχείο κανόνων.'],
      solution: ['`sudo suricata -T -S local.rules` parses every rule and reports "successfully loaded" or the exact line that failed. Do it after every edit.', 'Το `sudo suricata -T -S local.rules` αναλύει κάθε κανόνα και αναφέρει «successfully loaded» ή την ακριβή γραμμή που απέτυχε. Κάντε το μετά από κάθε αλλαγή.'],
      cmd: 'sudo suricata -T -S local.rules',
      run: (r) => /\bsuricata\b/.test(r.line) && /\s-T\b/.test(r.line) && /successfully loaded/.test(r.blue?.shellText ?? ''),
    },
    {
      id: 'syn-rule', xp: 45,
      title: ['Catch a SYN scan', 'Πιάστε μια σάρωση SYN'],
      task: ['Write a rule with `flags:S` and a `detection_filter` (track by_src, count 20, seconds 10). Then SYN-scan the vault, `10.10.10.66`, and make your rule fire.', 'Γράψτε κανόνα με `flags:S` και `detection_filter` (track by_src, count 20, seconds 10). Μετά κάντε σάρωση SYN στο θησαυροφυλάκιο, `10.10.10.66`, και κάντε τον κανόνα σας να ενεργοποιηθεί.'],
      hint: ['Start from the rule on the anatomy card. Add it with the rule editor or `echo \'...\' >> local.rules`, test it, then `sudo nmap -sS 10.10.10.66`.', 'Ξεκινήστε από τον κανόνα της κάρτας ανατομίας. Προσθέστε τον με τον επεξεργαστή κανόνων ή `echo \'...\' >> local.rules`, ελέγξτε τον και μετά `sudo nmap -sS 10.10.10.66`.'],
      solution: ['A default scan sends a SYN to 1,000 ports in a few seconds (the vault\'s filtered ports get a second try): the first 20 stay quiet and every one after them raises an alert. That flood is why scan rules also need `threshold` before they go to a SIEM.', 'Μια προεπιλεγμένη σάρωση στέλνει SYN σε 1.000 θύρες μέσα σε λίγα δευτερόλεπτα (οι filtered θύρες του θησαυροφυλακίου δέχονται και δεύτερη δοκιμή): τα πρώτα 20 περνούν αθόρυβα και κάθε επόμενο σηκώνει ειδοποίηση. Αυτή η πλημμύρα είναι ο λόγος που οι κανόνες σάρωσης χρειάζονται και `threshold` πριν φτάσουν σε SIEM.'],
      cmd: `echo '${SYN_RULE}' >> local.rules\nsudo nmap -sS 10.10.10.66`,
      run: (r) => !!r.blue?.alerts.some((a) => a.pkt.proto === 'TCP' && a.pkt.flags === 'S' && a.pkt.dir === 'out' && !!a.rule.flags && flagsMatch(a.rule.flags, 'S') && !flagsMatch(a.rule.flags, 'SA') && !!a.rule.detectionFilter),
    },
    {
      id: 'xmas-rule', xp: 30,
      title: ['Light up the Christmas tree', 'Ανάψτε το χριστουγεννιάτικο δέντρο'],
      task: ['Write a rule that matches FIN+PSH+URG and catch an Xmas scan (`-sX`) of web01, `10.10.10.10`.', 'Γράψτε κανόνα που ταιριάζει FIN+PSH+URG και πιάστε μια σάρωση Xmas (`-sX`) στο web01, `10.10.10.10`.'],
      hint: ['Three letters in the flags keyword, in any order. No threshold needed: real traffic never looks like this.', 'Τρία γράμματα στη λέξη-κλειδί flags, με οποιαδήποτε σειρά. Δεν χρειάζεται κατώφλι: η κανονική κίνηση δεν μοιάζει ποτέ έτσι.'],
      solution: ['`flags:FPU;` matches exactly FIN, PSH and URG. On web01 the open ports stay silent, Nmap retries once, and each try raises an alert.', 'Το `flags:FPU;` ταιριάζει ακριβώς FIN, PSH και URG. Στο web01 οι ανοιχτές θύρες μένουν σιωπηλές, το Nmap ξαναδοκιμάζει μία φορά και κάθε προσπάθεια σηκώνει ειδοποίηση.'],
      cmd: `echo 'alert tcp $EXTERNAL_NET any -> $HOME_NET any (msg:"LOCAL Xmas scan"; flags:FPU; classtype:attempted-recon; sid:1000003; rev:1;)' >> local.rules\nsudo nmap -sX -p 22,80,443 10.10.10.10`,
      run: (r) => !!r.scan.opts?.techniques.includes('sX') && !!r.blue?.alerts.some((a) => a.pkt.flags === 'FPU' && !!a.rule.flags),
    },
    {
      id: 'null-rule', xp: 30,
      title: ['Nothing at all', 'Τίποτα απολύτως'],
      task: ['Write a rule for TCP packets with **no flags** and catch a NULL scan (`-sN`) of `10.10.10.10`.', 'Γράψτε κανόνα για πακέτα TCP **χωρίς καμία σημαία** και πιάστε μια σάρωση NULL (`-sN`) στο `10.10.10.10`.'],
      hint: ['In the flags keyword, "no flags" is written as a digit.', 'Στη λέξη-κλειδί flags, το «καμία σημαία» γράφεται με ένα ψηφίο.'],
      solution: ['`flags:0;` matches a TCP header with every flag clear. No operating system sends that, so any match is a scanner.', 'Το `flags:0;` ταιριάζει κεφαλίδα TCP με όλες τις σημαίες σβηστές. Κανένα λειτουργικό σύστημα δεν στέλνει κάτι τέτοιο, οπότε κάθε ταίριασμα είναι σαρωτής.'],
      cmd: `echo 'alert tcp $EXTERNAL_NET any -> $HOME_NET any (msg:"LOCAL NULL scan"; flags:0; classtype:attempted-recon; sid:1000002; rev:1;)' >> local.rules\nsudo nmap -sN -p 22 10.10.10.10`,
      run: (r) => !!r.scan.opts?.techniques.includes('sN') && !!r.blue?.alerts.some((a) => a.pkt.proto === 'TCP' && a.pkt.flags === '' && !!a.rule.flags && a.rule.flags.set === ''),
    },
    {
      id: 'nse-rule', xp: 40,
      title: ['The script engine gives itself away', 'Η μηχανή σεναρίων προδίδεται'],
      task: ['Write an `alert http` rule that matches the **Nmap Scripting Engine** User-Agent, then run the default scripts against port 80 of `10.10.10.10`.', 'Γράψτε κανόνα `alert http` που ταιριάζει το User-Agent της **Nmap Scripting Engine** και μετά τρέξτε τα προεπιλεγμένα σενάρια στη θύρα 80 του `10.10.10.10`.'],
      hint: ['Use the `http.user_agent` buffer, then a `content` with the words, plus `nocase`. Scan with `sudo nmap -sC -p 80 10.10.10.10`.', 'Χρησιμοποιήστε τον buffer `http.user_agent`, μετά ένα `content` με τις λέξεις και `nocase`. Σαρώστε με `sudo nmap -sC -p 80 10.10.10.10`.'],
      solution: [`NSE's HTTP scripts send \`User-Agent: ${NSE_UA}\`. Emerging Threats ships the same idea as "ET SCAN Nmap Scripting Engine User-Agent Detected". An attacker can change the header with \`--script-args http.useragent\`, so this catches the careless, not the careful.`, `Τα σενάρια HTTP του NSE στέλνουν \`User-Agent: ${NSE_UA}\`. Το Emerging Threats έχει την ίδια ιδέα ως «ET SCAN Nmap Scripting Engine User-Agent Detected». Ο επιτιθέμενος μπορεί να αλλάξει την κεφαλίδα με \`--script-args http.useragent\`, οπότε έτσι πιάνετε τους απρόσεκτους, όχι τους προσεκτικούς.`],
      cmd: `echo 'alert http $EXTERNAL_NET any -> $HOME_NET any (msg:"LOCAL NSE User-Agent"; flow:established,to_server; http.user_agent; content:"Nmap Scripting Engine"; nocase; classtype:web-application-attack; sid:1000007; rev:1;)' >> local.rules\nsudo nmap -sC -p 80 10.10.10.10`,
      run: (r) => !!r.blue?.alerts.some((a) => a.rule.contents.some((c) => c.pattern.toLowerCase().includes('nmap scripting engine')) && (a.pkt.payload ?? '').includes('Nmap Scripting Engine')),
    },
    {
      id: 'fast-count', xp: 30,
      title: ['Count the alerts', 'Μετρήστε τις ειδοποιήσεις'],
      task: ['Load the reference rules, empty fast.log, then run `sudo nmap -sX -p 22,80,443 10.10.10.10`. How many **Xmas** alerts are in fast.log?', 'Φορτώστε τους κανόνες αναφοράς, αδειάστε το fast.log και μετά τρέξτε `sudo nmap -sX -p 22,80,443 10.10.10.10`. Πόσες ειδοποιήσεις **Xmas** έχει το fast.log;'],
      hint: ['`sudo cp reference.rules local.rules`, `sudo truncate -s 0 fast.log`, the scan, then `grep -c Xmas fast.log`. Three ports, but think about what Nmap does when a port stays silent.', '`sudo cp reference.rules local.rules`, `sudo truncate -s 0 fast.log`, η σάρωση και μετά `grep -c Xmas fast.log`. Τρεις θύρες, αλλά σκεφτείτε τι κάνει το Nmap όταν μια θύρα μένει σιωπηλή.'],
      solution: ['**6**: all three ports are open, so they ignore the Xmas packet, and Nmap sends each probe a second time before it settles on open|filtered. The sensor counts packets, not ports.', '**6**: και οι τρεις θύρες είναι ανοιχτές, άρα αγνοούν το πακέτο Xmas, και το Nmap στέλνει κάθε probe δεύτερη φορά πριν καταλήξει σε open|filtered. Ο αισθητήρας μετρά πακέτα, όχι θύρες.'],
      cmd: 'sudo cp reference.rules local.rules\nsudo truncate -s 0 fast.log\nsudo nmap -sX -p 22,80,443 10.10.10.10\ngrep -c Xmas fast.log',
      flag: { kind: 'lab', answers: ['6'], format: 'number', placeholder: 'NMAP{n}' },
    },
    {
      id: 'df-keyword', xp: 20,
      title: ['Patterns, not packets', 'Μοτίβα, όχι πακέτα'],
      task: ['Which rule keyword makes a rule fire only after N matches from one source within S seconds?', 'Ποια λέξη-κλειδί κάνει έναν κανόνα να ενεργοποιείται μόνο μετά από N ταιριάσματα από μία πηγή μέσα σε S δευτερόλεπτα;'],
      hint: ['Two words joined by an underscore; it is on the anatomy card.', 'Δύο λέξεις ενωμένες με κάτω παύλα· βρίσκεται στην κάρτα ανατομίας.'],
      solution: ['`detection_filter`. Use `threshold` when you want to *limit* how often a rule logs.', 'Το `detection_filter`. Το `threshold` το χρησιμοποιείτε όταν θέλετε να *περιορίσετε* πόσο συχνά καταγράφει ένας κανόνας.'],
      cmd: 'cat reference.rules',
      flag: { kind: 'recall', answers: ['detection_filter', 'detection filter'], placeholder: 'NMAP{keyword}' },
    },
    {
      id: 'fpu-predict', xp: 25,
      title: ['Which scan trips it?', 'Ποια σάρωση τον ενεργοποιεί;'],
      task: ['A rule says `flags:FPU;`. Which Nmap scan option will set it off?', 'Ένας κανόνας γράφει `flags:FPU;`. Ποια επιλογή σάρωσης του Nmap θα τον ενεργοποιήσει;'],
      hint: ['FIN, PSH and URG all lit at once, like a decorated tree.', 'FIN, PSH και URG όλα αναμμένα μαζί, σαν στολισμένο δέντρο.'],
      solution: ['`-sX`, the Xmas scan. `-sF` sets only FIN and `-sN` sets nothing, so this rule ignores both.', 'Το `-sX`, η σάρωση Xmas. Το `-sF` ανάβει μόνο το FIN και το `-sN` τίποτα, οπότε αυτός ο κανόνας αγνοεί και τα δύο.'],
      cmd: 'sudo nmap -sX -p 22 10.10.10.10',
      flag: { kind: 'predict', answers: ['-sX', 'sX', 'xmas', 'xmas scan', '-sx'], placeholder: 'NMAP{-sX}' },
    },
  ],
  codex: [
    { term: 'sudo suricata -T -S local.rules', detail: ['Test a rule file without starting the engine.', 'Έλεγχος αρχείου κανόνων χωρίς εκκίνηση της μηχανής.'] },
    { term: 'flags:S / FPU / F / 0', detail: ['SYN, Xmas, FIN and NULL scans. +, *, ! modify; ",CE" ignores ECN bits.', 'Σαρώσεις SYN, Xmas, FIN και NULL. Τα +, *, ! τροποποιούν· το ",CE" αγνοεί τα bit ECN.'] },
    { term: 'detection_filter', detail: ['Fire only after N matches per source/destination within S seconds.', 'Ενεργοποίηση μόνο μετά από N ταιριάσματα ανά πηγή/προορισμό σε S δευτερόλεπτα.'] },
    { term: 'threshold: type limit|threshold|both', detail: ['Rate-limit how often a rule logs.', 'Περιορίζει πόσο συχνά καταγράφει ένας κανόνας.'] },
    { term: "jq -r '.src_ip' eve.json | sort | uniq -c", detail: ['Count alerts per source.', 'Μέτρηση ειδοποιήσεων ανά πηγή.'] },
    { term: 'tcpdump -nn -r capture.pcap', detail: ['Read the packets of the last scan of the range.', 'Ανάγνωση των πακέτων της τελευταίας σάρωσης του δικτύου.'] },
  ],
};

export default m;
