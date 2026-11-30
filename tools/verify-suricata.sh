#!/usr/bin/env bash
# Check NmapLab's Suricata reference rules against REAL nmap traffic and the REAL
# Suricata, on Kali. Scans only this machine's loopback (127.0.0.x); nothing leaves it.
#
#   sudo bash verify-suricata.sh reference.rules
set -u
[ "$(id -u)" -eq 0 ] || { echo "run as root: sudo bash $0 reference.rules"; exit 1; }
RULES=$(readlink -f "${1:-reference.rules}")
W=$(mktemp -d /tmp/nmaplab-ids.XXXX)
command -v suricata >/dev/null || { echo "installing suricata..."; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq suricata jq >/dev/null; }
command -v jq >/dev/null || DEBIAN_FRONTEND=noninteractive apt-get install -y -qq jq >/dev/null
echo "$(suricata -V | head -1)  |  $(nmap -V | head -1)"

# On loopback the attacker and the target are both 127.0.0.x, so the sensor's
# HOME_NET is the target and EXTERNAL_NET is "any".
VARS=(--set 'vars.address-groups.HOME_NET=[127.0.0.0/8]' --set 'vars.address-groups.EXTERNAL_NET=any')

echo; echo "=== 1. suricata -T (rule syntax)"
suricata -T -S "$RULES" "${VARS[@]}" -l "$W" 2>&1 | grep -E "Error|error|rules successfully loaded|Configuration provided was successfully loaded" | sed 's/^/   /'

echo; echo "=== 2. real nmap traffic on loopback -> $W/scan.pcap"
(cd "$W" && python3 -m http.server 8088 >/dev/null 2>&1 &) ; sleep 1
tcpdump -i lo -U -w "$W/scan.pcap" >/dev/null 2>&1 & TD=$!; sleep 1
nmap -n -sS -p 1-1000 127.0.0.1 >/dev/null          # SYN scan          -> 1000001
nmap -n -sN -p 1-50 127.0.0.1 >/dev/null            # NULL              -> 1000002
nmap -n -sX -p 1-50 127.0.0.1 >/dev/null            # Xmas              -> 1000003
nmap -n -sF -p 1-50 127.0.0.1 >/dev/null            # FIN               -> 1000004
nmap -n -sn -PE 127.0.0.1-30 >/dev/null             # ICMP echo sweep   -> 1000005
nmap -n -sU -p 1-60 --max-retries 0 127.0.0.1 >/dev/null  # UDP scan    -> 1000006
nmap -n -p 8088 --script http-title 127.0.0.1 >/dev/null  # NSE UA     -> 1000007
sleep 1; kill $TD; sleep 1; pkill -f "http.server 8088"
echo "   packets captured: $(tcpdump -nn -r "$W/scan.pcap" 2>/dev/null | wc -l)"

echo; echo "=== 3. suricata -r scan.pcap with the reference rules"
suricata -r "$W/scan.pcap" -S "$RULES" "${VARS[@]}" -l "$W" -k none >/dev/null 2>&1
echo "   alerts per signature (eve.json):"
jq -r 'select(.event_type=="alert") | "\(.alert.signature_id) \(.alert.signature)"' "$W/eve.json" | sort | uniq -c | sed 's/^/   /'

echo; echo "=== 4. expected signatures"
pass=0; fail=0
for sid in 1000001 1000002 1000003 1000004 1000005 1000006 1000007; do
  n=$(jq -r "select(.event_type==\"alert\" and .alert.signature_id==$sid) | 1" "$W/eve.json" | wc -l)
  if [ "$n" -gt 0 ]; then echo "PASS  sid $sid fired $n time(s)"; pass=$((pass+1)); else echo "FAIL  sid $sid did not fire"; fail=$((fail+1)); fi
done
echo "NOTE  sid 1000008 watches 10.10.10.66:47823, the app's training range; not reproducible on loopback."
echo; echo "=== 5. log format samples"
echo "   fast.log:"; head -3 "$W/fast.log" | sed 's/^/   /'
echo "   eve.json alert keys: $(jq -c 'select(.event_type=="alert") | keys' "$W/eve.json" | head -1)"
echo; echo "PASS $pass   FAIL $fail   (work dir: $W)"
