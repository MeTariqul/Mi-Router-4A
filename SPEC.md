# R4AC router interface: specification and gap audit

Enhanced from the "Ideal Router Firmware" page-by-page specification (30 December 2026) and checked against
`R4AC-OpenWrt/`. Target: Xiaomi Mi Router 4A 100M (MT7628, 64 MB RAM, 16 MB flash, OpenWrt).

Status: **Have** = already there · **Added** = added in this pass · **Later** = fits the router, not built yet ·
**Hardware** = the router cannot run it, so it is not shown.

## Rules added to the original

1. **Every change is reversible or confirmed.** Network, Wi-Fi and firewall changes roll back unless the browser
   can still reach the router. Window: 30 s, 90 s when Wi-Fi restarts (the original said a flat 60 s).
2. **Per-form Save, no global pending bar.** One form is one rollback, so it is clear which change was undone.
3. **No feature that only looks like it works.** A control is hidden when its package or hardware is missing.
4. **Budget.** Web files stay under 300 KB uncompressed; no framework, no CDN; an added daemon needs a stated
   RAM and flash cost.
5. **Rights follow features.** Every new command is listed one by one in the rpcd ACL.
6. **Hotspot settings live only on the Hotspot page.** Other pages leave the customer Wi-Fi alone.
7. **Basic / Advanced.** One switch in the top bar, remembered per browser.

## Page by page

| Page | Have | Added | Later | Hardware |
|---|---|---|---|---|
| Global layout | sidebar, search, theme, sign out | Basic/Advanced switch | internet status and notifications in the top bar, Bangla | |
| Setup wizard | password, Wi-Fi, country, time zone | internet type with PPPoE/fixed details, internet test, Wi-Fi QR | language, restore inside setup, mode choice | |
| Sign-in | password, 15 min session, HTTPS on port 443 | forgotten-password steps | server-side attempt limit, two-factor | |
| Dashboard | status, live graph, health, devices, map, alerts | latency and loss, port diagram with link speed, quick actions (restart, pause internet, guest Wi-Fi, speed test), new-device alert | ISP name, rearrangeable widgets | temperature sensor |
| Devices | list, search, filters, rename, reserve, block, Wake-on-LAN, schedule | new and private-address badges, first seen, CSV export | vendor names, groups, speed limit, priority | |
| Internet | DHCP, PPPoE, fixed, DNS, MTU, IPv6 | connect / disconnect, connection log with plain PPPoE errors, shared-address (CGNAT) warning, cloned MAC | VLAN tag | cellular, USB tethering |
| Multi-WAN | | | failover over repeater + cable (partly: route metric) | load balancing needs two uplinks |
| Wi-Fi | both bands, WPA2/WPA3, channel, width, power, guest, QR, hours, channel scan | | guest expiry and speed limit, IoT network, 802.11r | 6 GHz, Wi-Fi 7 |
| Mesh and repeater | repeater | | | mesh |
| Home network | address, DHCP range, reservations | lease table, local names (custom DNS records), address clash warning | VLAN grid | link aggregation |
| DNS and ad blocking | DNS services, website blocking, cache size | custom records | DoH/DoT, blocklists, query statistics | |
| Firewall | score with fixes | SYN flood protection, ping reply, drop invalid packets | blocked counters, rule editor, country blocking | intrusion detection |
| Port forwarding | rules, risky-port warning, clash check | DMZ, CGNAT warning | port triggering, 1:1 NAT, UPnP | |
| Family | schedules, website blocking | pause the internet | profiles, daily limits, safe search | |
| QoS | smart queue (CAKE), fast routing | speed test with bufferbloat grade | priority presets, per-device limits | |
| Statistics | live graph, per-device totals | CSV export of devices | daily and monthly history, data cap | |
| VPN | | | WireGuard (WIREGUARD=1 in modules.conf) | OpenVPN is too heavy |
| Remote access / DDNS | | | DDNS (DDNS=1 in modules.conf) | |
| USB and storage | | | | no USB port |
| Diagnostics | step check, ping, traceroute, DNS, log | cable step, speed test | packet capture | cable test |
| Logs | log with text filter, download | topic and severity filters | e-mail / Telegram alerts, remote syslog | |
| System and firmware | backup, restore, checked upgrade, reset, reboot schedule, NTP, SSH keys | | update check, encrypted backup, LED control, extra users | A/B partitions |
| About and help | | model and version, privacy statement, licences, support report without secrets | help text on every setting | |

## Build order for what is left

1. Test this release on the router with the checklist in `R4AC-OpenWrt/README.md`.
2. Bangla and English.
3. HTTPS (`luci-ssl`, about 500 KB flash: measure first).
4. Daily and monthly statistics (`nlbwmon`).
5. WireGuard, then DDNS.
