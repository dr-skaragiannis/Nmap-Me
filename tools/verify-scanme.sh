#!/usr/bin/env bash
# Check NmapLab's recall and prediction flags against the real Nmap on Kali.
# Nothing here depends on your network: it reads Nmap's own data files, help and
# man page, and sends probes only to localhost and to 192.0.2.1 (TEST-NET-1, a
# documentation address that never answers). scanme.nmap.org is not scanned.
# Lab flags come from the app's training range and are covered by its unit tests.
#
#   sudo bash verify-scanme.sh
set -u
[ "$(id -u)" -eq 0 ] || { echo "run as root: sudo bash $0"; exit 1; }
D=/usr/share/nmap
# The man page as roff source with the escapes removed (\- becomes -, \fB bold markers go).
MAN=$(zcat /usr/share/man/man1/nmap.1.gz 2>/dev/null | sed 's/\\-/-/g; s/\\f[BIRP]//g' | tr -s ' \n' ' ')
HELP=$(nmap -h)
pass=0; fail=0
ok() { printf 'PASS  %-30s NMAP{%s}\n' "$1" "$2"; pass=$((pass + 1)); }
no() { printf 'FAIL  %-30s NMAP{%s}  (%s)\n' "$1" "$2" "$3"; fail=$((fail + 1)); }
chk() { if eval "$3" >/dev/null 2>&1; then ok "$1" "$2"; else no "$1" "$2" "$3"; fi; }
note() { printf 'NOTE  %-30s NMAP{%s}  %s\n' "$1" "$2" "$3"; }

echo "$(nmap -V | head -1)"
# A local listener gives every probe an open port to talk to; port 1 stays closed.
(python3 -m http.server 4444 --bind 127.0.0.1 >/dev/null 2>&1 &) ; sleep 2
RAW=$(zcat /usr/share/man/man1/nmap.1.gz 2>/dev/null)

numservices() { nmap -sT $1 -oX - 127.0.0.1 2>/dev/null | grep -o 'numservices="[0-9]*"' | grep -o '[0-9]*'; }
TOP=$(numservices ""); FAST=$(numservices "-F")
# The RST that ends a SYN-scan handshake comes from your kernel (it never opened that connection), so capture it.
(timeout 8 tcpdump -nli lo 'tcp port 4444' > /tmp/nmaplab-syn.txt 2>/dev/null &) ; sleep 1
SYN=$(nmap -sS -p 1,4444 --reason 127.0.0.1 2>&1); sleep 2
WIRE=$(cat /tmp/nmaplab-syn.txt)
XMAS=$(nmap -sX -p 4444 --packet-trace 127.0.0.1 2>&1)
DISC=$(nmap -sn --send-ip --packet-trace 192.0.2.1 2>&1)
UDP=$(nmap -Pn -sU -p 9 --max-retries 1 192.0.2.1 2>&1)
OSWARN=$(nmap -O -p 4444 127.0.0.1 2>&1)

echo; echo "=== 01 First contact"
chk first-contact:default-ports 1000 '[ "$TOP" = 1000 ]'
chk first-contact:services-file nmap-services "test -s $D/nmap-services"
chk first-contact:v6-option -6 'grep -qE "^ +-6: " <<<"$HELP"'
note first-contact:permission permission "concept (book ch. 1, scanme rules)"
echo "=== 02 Ports and states"
chk knock-knock:fast-count 100 '[ "$FAST" = 100 ]'
chk knock-knock:closed-reply RST 'grep -qE "^1/tcp +closed .*reset" <<<"$SYN"'
chk knock-knock:all-option -p- 'grep -qF -- "-p-" <<<"$MAN"'
echo "=== 03 Host discovery"
chk lights-in-the-dark:syn-probe 443 'grep -qE "SENT.*> 192\.0\.2\.1:443 S " <<<"$DISC"'
echo "=== 04 Scan techniques"
chk silent-running:syn-teardown RST 'grep -qE "127\.0\.0\.1\.4444 > .*Flags \[S\.\]" <<<"$WIRE" && grep -qE "> 127\.0\.0\.1\.4444: Flags \[R\]" <<<"$WIRE"'
chk silent-running:udp-silence "open|filtered" 'grep -qE "^9/udp +open\|filtered" <<<"$UDP"'
chk silent-running:xmas-flags "FIN PSH URG" 'grep -qE "SENT.*> 127\.0\.0\.1:4444 FPU " <<<"$XMAS"'
echo "=== 05 Services and versions"
chk banner-grab:probes-file nmap-service-probes "test -s $D/nmap-service-probes"
chk banner-grab:intensity 7 'grep -F -A12 "version\\-intensity" <<<"$RAW" | grep -q "default is 7"'
note banner-grab:backport backporting "concept (book ch. 6)"
echo "=== 06 OS detection"
note fingerprint:ttl-hops 11 "arithmetic: 64 - 53"
chk fingerprint:need-closed closed 'grep -q "at least 1 open and 1 closed port" <<<"$OSWARN"'
chk fingerprint:a-traceroute --traceroute 'grep -qiE "enables? OS detection.{0,200}traceroute" <<<"$MAN$HELP"'
echo "=== 07 NSE"
chk script-engine:sc-equals default 'grep -qE "\-sC: equivalent to --script=default" <<<"$HELP"'
chk script-engine:script-help --script-help 'grep -qF -- "--script-help" <<<"$HELP"'
chk script-engine:safe-category safe 'nmap --script-help safe | grep -q "Categories:.*safe"'
chk script-engine:vuln-safe "vuln and safe" 'nmap --script-help "vuln and safe" | grep -q "Categories:.*vuln.*safe\|Categories:.*safe.*vuln"'
echo "=== 08 Timing and output"
chk ghost-protocol:grepable -oG 'grep -qE "\-oN/-oX/-oS/-oG" <<<"$HELP"'
chk ghost-protocol:default-timing -T3 'grep -qiE "Normal mode is the default" <<<"$MAN"'
chk ghost-protocol:max-rate "--max-rate 50" 'grep -qF -- "--max-rate" <<<"$HELP" && nmap --max-rate 50 -p 4444 127.0.0.1 | grep -q "1 host up"'

echo "=== 11 Smoke and mirrors"
MTU=$(nmap --mtu 10 -p 4444 127.0.0.1 2>&1)
DECOY=$(nmap -n -D RND:5,ME -p 4444 --packet-trace 127.0.0.1 2>&1 | grep "^SENT.*> 127\.0\.0\.1:4444 S " | awk '{print $4}' | cut -d: -f1 | sort -u | wc -l)
BADSUM=$(nmap -n --badsum -p 4444 127.0.0.1 2>&1)
FRAG=$(nmap -n -f -p 4444 --packet-trace 127.0.0.1 2>&1)
note smoke-and-mirrors:nat-hops 0 "arithmetic: 255 - 255"
note smoke-and-mirrors:who-answered middlebox "concept (book ch. 2, Q5)"
chk smoke-and-mirrors:lwip lwIP 'grep -q "lwIP" $D/nmap-os-db && grep -qi "virtualbox.*nat\|lwip.*nat" $D/nmap-os-db'
note smoke-and-mirrors:documented 22,80,9929,31337 "book ch. 1 (Appendix B); the lab terminal models it"
chk smoke-and-mirrors:fragment "-f" 'grep -q "4444/tcp open" <<<"$FRAG"'
chk smoke-and-mirrors:mtu 8 'grep -q "multiple of 8" <<<"$MTU"'
chk smoke-and-mirrors:decoys 6 '[ "$DECOY" = 6 ]'
chk smoke-and-mirrors:badsum filtered 'grep -qE "^4444/tcp +filtered" <<<"$BADSUM"'

pkill -f "http.server 4444" 2>/dev/null
echo; echo "PASS $pass   FAIL $fail   (NOTE lines are concepts, not checkable with a command)"
