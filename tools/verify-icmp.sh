#!/usr/bin/env bash
# The ping-sweep rule (sid 1000005) against real ICMP echo requests on loopback.
# (nmap -sn does not ping 127.0.0.x: it knows local addresses are up.)
set -u
W=$(mktemp -d /tmp/nmaplab-icmp.XXXX)
tcpdump -i lo -U -w "$W/icmp.pcap" icmp >/dev/null 2>&1 & T=$!; sleep 1
ping -n -c 15 -i 0.2 127.0.0.1 >/dev/null; sleep 1; kill $T; sleep 1
suricata -r "$W/icmp.pcap" -S "${1:-reference.rules}" --set 'vars.address-groups.HOME_NET=[127.0.0.0/8]' --set 'vars.address-groups.EXTERNAL_NET=any' -l "$W" -k none >/dev/null 2>&1
echo "echo requests: $(tcpdump -nn -r "$W/icmp.pcap" 2>/dev/null | grep -c 'echo request')"
n=$(jq -r 'select(.event_type=="alert" and .alert.signature_id==1000005) | 1' "$W/eve.json" | wc -l)
[ "$n" -gt 0 ] && echo "PASS  sid 1000005 fired $n time(s)" || echo "FAIL  sid 1000005 did not fire"
