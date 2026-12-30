# R4AC Custom OpenWrt Firmware

By **[MeTariqul](https://github.com/MeTariqul)**. New here? Read the [user guide](../docs/USER_GUIDE.md).

Custom OpenWrt firmware for Xiaomi Mi Router 4A 100M Edition (R4AC) with a
lightweight web interface running on the router at http://192.168.1.1.

SoC: MediaTek MT7628 (ramips/mt76x8, mipsel_24kc). 64 MB RAM, 16 MB flash.
NOT the Gigabit R4A (MT7621) - never use its images.

## Download a pre-built image
Built images live on the [Releases page](https://github.com/MeTariqul/Mi-Router-4A/releases/latest),
not in this repository. Each release gives the file, its SHA-256 and the profile it was built for.
Verify the hash before flashing, and confirm the profile matches your router (STEP 0 below).
To publish a build of your own, see [docs/RELEASING.md](../docs/RELEASING.md).

## STEP 0: Confirm your variant (do not skip)
Before building, confirm:
1. Label text on the router (model + region).
2. Stock firmware version from MiWiFi admin.
3. Flash chip (read with `cat /proc/mtd` after gaining shell, or from wiki).
4. PC OS (Windows -> use WSL for ImageBuilder).

Profiles (pick exactly one):
- xiaomi_mi-router-4a-100m (China)
- xiaomi_mi-router-4a-100m-intl
- xiaomi_mi-router-4a-100m-intl-v2

OpenWrt wiki (verify current page): https://openwrt.org/toh/xiaomi/mi_router_4a_100m
If the variant is unclear, STOP and do not flash.

## Keep the interface after a factory reset
A factory reset erases everything added to a running router, including files copied by `deploy.py`.
Only what is built into the firmware image stays. To build and install it:

1. Once only, in PowerShell as administrator: `wsl --install`, then restart the PC and create a Linux user.
2. Ask the router which model it is: `ssh root@192.168.1.1 cat /tmp/sysinfo/board_name`
   (`xiaomi,mi-router-4a-100m-intl` means profile `xiaomi_mi-router-4a-100m-intl`).
3. In this folder: `wsl bash ./make-image.sh <profile>`
4. In the router page: Maintenance, Firmware. Choose `output/...sysupgrade.bin`, paste the SHA-256
   the build printed, and install. Back up first.

After that, a reset brings back a clean router that still has this interface. The password is empty again
and Wi-Fi is normally off, so connect by cable and run the setup.
Installing an official OpenWrt image later removes the interface; build a new image to upgrade.

## a) Building the image
1. Install WSL (Ubuntu) on Windows.
2. Download the ImageBuilder for the latest stable release:
   https://downloads.openwrt.org/releases/<version>/targets/ramips/mt76x8/
   File: openwrt-imagebuilder-<version>-ramips-mt76x8.Linux-x86_64.tar.zst
3. Extract: `tar --zstd -xf openwrt-imagebuilder-*.tar.zst -C ~/`
4. Run, with your confirmed profile: `./build.sh ~/openwrt-imagebuilder-... xiaomi_mi-router-4a-100m-intl`
5. The image is `output/*-sysupgrade.bin`.

### Or: add the interface to a router that already runs OpenWrt
`python deploy.py 192.168.1.1` copies the web files and permissions. LuCI is not needed: the interface uses
`rpcd-mod-luci` (device lists), `rpcd-mod-ucode`, `cgi-io` and `uhttpd-mod-ubus`, and its own small plugin for the
password. Images built here contain no LuCI. A factory reset of an official image brings LuCI back.
Old LuCI links and unknown addresses on the router lead to this interface.

## b) Back up all flash partitions first
On the router (stock or OpenWrt shell):
```
cat /proc/mtd
```
Expected partitions include u-boot, Factory, firmware/OS1. Back up each:
```
dd if=/dev/mtd0 of=/tmp/uboot.bin
# repeat for every mtd device
```
Copy backups to your PC. Verify checksums: `sha256sum /tmp/*.bin`.
Never write to Bootloader or Factory partitions.

## c) First install from Xiaomi stock firmware
Only supported on stock firmware versions that OpenWRTInvasion supports.
1. Set PC static IP 192.168.31.100/24, gateway 192.168.31.1.
2. Use OpenWRTInvasion to gain root SSH on stock firmware.
3. Verify: `cat /proc/mtd` (layout must be expected; stop if not).
4. Verify image checksum on PC: `sha256sum firmware.bin` matches downloads.openwrt.org.
5. Upload: `scp firmware.bin root@192.168.31.1:/tmp/`
6. On router: `mtd -e OS1 -r write /tmp/firmware.bin OS1`
   Router reboots into OpenWrt at 192.168.1.1.

## d) Upgrading from existing OpenWrt
```
sysupgrade -T /tmp/firmware.bin   # test first
sysupgrade /tmp/firmware.bin      # apply
```
Warns before downgrade. Keep settings with default sysupgrade.

## e) Failsafe mode and recovery
OpenWrt failsafe:
- Power off, hold reset, power on, hold until LED blinks fast.
- Set PC static IP 192.168.1.10/24.
- `ssh root@192.168.1.1` (no password in failsafe on older builds), then `mount_root; firstboot; reboot`.

Xiaomi MiWiFi Repair Tool:
- Set PC static IP 192.168.31.100/24.
- Download correct stock firmware for your variant.
- Open tool, select firmware, start.
- Power off router, hold reset, power on until LED blinks orange.
- Tool flashes stock; router reboots.

LED signals: orange blink = recovery; blue solid = normal; rapid blink = failsafe/boot.

### Extra packages
The build adds these by default (see modules.conf): smart queue (SQM) and Wake-on-LAN.
`deploy.py` copies files only. On a router that is already running, install them once over SSH:

    apk update && apk add sqm-scripts etherwake

(OpenWrt 24.10 and older use `opkg` instead of `apk`.)

## Web interface
| Page | What it does |
|---|---|
| Overview | Internet status, live traffic, health, network map, top devices |
| Devices | Who is connected, signal and usage; rename, reserve an address, block |
| Wi-Fi | Both bands, guest network, QR codes, channel check, night-time off |
| Family | Internet schedules and website blocking |
| Internet, Home network, Port forwarding | Connection type, DNS filtering, addresses, rules |
| Repeater | Use another Wi-Fi as the internet source and share it; keeps settings only if it connects, pauses the link if it is lost |
| Hotspot | Everything about the HotZone hotspot: the master **Hotspot on/off** switch (one action: customer Wi-Fi, login page and web-app link together), start, stop and start-at-boot of the login page and the link to the web app, the web app address and sync key, the captive portal (name, port, how often plans are checked, on or off), the per-customer speed limit, the customer Wi-Fi name and on/off, and per-voucher Wi-Fi passwords |
| Performance | One-click stable settings, fast routing, smart queue, internet auto-recovery, DNS cache |
| Security | Score with a fix button for each problem |
| Diagnostics | Step-by-step connection check, ping, traceroute, DNS, system log |
| Maintenance | Backup, restore, verified firmware upgrade, restart, reset |
| System | Password, appearance, name, time zone, SSH keys |
| About and help | Model and version, what leaves your network, licences, support report without passwords |

A **Basic / Advanced** button in the top bar shows extra settings: DMZ, firewall protection, local names,
cloned MAC address and CSV export. Also on the pages above: cable ports and connection quality, pause the
internet, new-device notice, connect/disconnect with a connection log, current leases, speed test with a
bufferbloat grade, and log filters. What is still missing is listed in [SPEC.md](../SPEC.md).

- Plain HTML, CSS and JavaScript. No CDN, works offline, no framework.
- Ctrl+K searches settings and devices.
- Demo mode: serve `web/` and open `/?mock`. `mock.js` is not put in the image.

## Safety
- Settings are applied with OpenWrt's rollback: if the browser cannot reach the router afterwards, the change is undone.
  Changing the router's own address cannot use rollback and says so first.
- The permission file (overlay/usr/share/rpcd/acl.d/custom-ui.json) lists each right and command. It is
  root-equivalent by design, so it is only ever given to the root user of this interface.
- The customer Wi-Fi of the HotZone hotspot (`r4hs_*`, the `hotspot` network) is set up on the Hotspot page and
  nowhere else: the Wi-Fi page and the first-run setup leave it alone, and the security check does not judge it,
  because nobody gets online until the captive portal has allowed them.
- Erasing and flashing need a typed word. Never write Bootloader or Factory.
- The firmware serves the page over HTTPS on port 443 as well as HTTP on port 80; the certificate is the
  router's own, so the browser warns once. Type the password over `https://` — over plain `http://` it crosses
  the network in clear text.
- A wrong password makes the sign-in page wait longer each time (up to 30 seconds), so guessing through this
  page is slow. A limit on the router itself and two-factor are still to do (see SPEC.md).
- The page sends a Content-Security-Policy that keeps scripts to this origin and stops it being framed.
  Note that a policy sent in the HTML `<meta>` tag cannot enforce the "do not frame me" rule: that needs an
  HTTP header, which uhttpd does not offer. On an all-HTTP network a hostile page could still frame it.

## Test checklist on real hardware (mostly still to do)
- [x] Image builds, fits in 16 MB and installs
- [x] Free RAM after boot > 20 MB (25 MB used of 58 MB shortly after start)
- [ ] Sign-in, first-run setup and password change
- [ ] Overview shows real traffic and devices
- [ ] Wi-Fi change, guest network (cannot reach the LAN) and channel scan
- [ ] Block, schedule and website block take effect
- [ ] PPPoE / static / DNS changes; rollback after a deliberately bad change
- [ ] Port forwarding from outside
- [ ] Backup download and restore
- [ ] Firmware upload, checksum refusal and upgrade
- [ ] Reboot, factory reset, failsafe mode
- [ ] Fast routing and smart queue: compare speed and ping under load
- [ ] Auto-recovery: unplug the modem and check the log, then plug it back
- [ ] Wi-Fi signal strength, device limit and hidden name
- [ ] Wake-on-LAN
- [ ] Repeater: correct password, wrong password, same address range, upstream switched off
- [ ] Cable ports: the Internet/LAN labels and speeds match the sockets on the case
- [ ] Disconnect, connect and reconnect the internet; cloned MAC address and clearing it
- [ ] Pause the internet (cable and Wi-Fi devices) and resume
- [ ] Speed test finishes; DMZ and ping reply from outside; a local name resolves

## Files
- web/ : interface source
- overlay/ : system files added to the image
- make-image.sh : download ImageBuilder and build · build.sh : image build · deploy.py : copy to a running router
- output/ : built images (gitignored) · publish them with [docs/RELEASING.md](../docs/RELEASING.md)

## Credits

Interface and firmware by [MeTariqul](https://github.com/MeTariqul). Built on [OpenWrt](https://openwrt.org/).
