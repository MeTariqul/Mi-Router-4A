# R4AC Firmware: user guide

**The one and only English firmware for this router**, the Xiaomi Mi Router 4A 100M Edition.

By [MeTariqul](https://github.com/MeTariqul)

## 1. What it is

A complete firmware with its own modern English interface, built on OpenWrt 24.10.5. You manage everything from
one place in your browser. It needs no cloud account and no app.

**Download it:** [Releases page](https://github.com/MeTariqul/Mi-Router-4A/releases/latest) — take the file
ending in `-squashfs-sysupgrade.bin`, check its SHA-256 (shown on the same page) before flashing, and never use
an image for a different router model.

## 2. Check your router first

| | |
|---|---|
| Model | Xiaomi Mi Router 4A **100M** Edition |
| Processor | MediaTek MT7628 |
| Memory / storage | 64 MB / 16 MB |
| Image profile | `xiaomi_mi-router-4a-100m` |

**Do not install it on the Gigabit edition or any other router.** The International editions need their own
image: build it with the matching profile (see the [build instructions](../R4AC-OpenWrt/README.md)).

## 3. Install

Use a network cable, and **do not unplug the router while it installs**. An interrupted install can leave the
router unusable until you recover it.

The router must already run OpenWrt. For a router with Xiaomi's original software, install OpenWrt first
(see the [router README](../R4AC-OpenWrt/README.md)).

1. Download the file ending in `sysupgrade.bin` and note its SHA-256.
2. If this firmware is already installed: open **Maintenance**, **Firmware**, choose the file, paste the SHA-256
   and confirm.
3. From plain OpenWrt: copy the file to the router, then install it over SSH.

```powershell
scp -O firmware.bin root@192.168.1.1:/tmp/
```

```powershell
ssh root@192.168.1.1 "sysupgrade /tmp/firmware.bin"
```

Wait about five minutes, then open http://192.168.1.1/

## 4. First setup

A new router has **no password and Wi-Fi is off**. Connect by cable and open http://192.168.1.1/. The setup
screen asks for:

1. A router password (at least 8 characters).
2. Your internet type: Automatic, PPPoE or Fixed address.
3. Wi-Fi name, password (at least 10 characters) and two-letter country code.
4. Time zone.

It then tests the internet and shows a QR code for joining your Wi-Fi.

## 5. The pages

| Page | What you can do |
|---|---|
| Overview | Internet status, live traffic, connection quality, cable ports, quick actions, new-device notice |
| Devices | See who is connected, rename, reserve an address, block, wake a computer |
| Wi-Fi | Names, passwords, channels, guest network, night-time off, channel check |
| Family | Internet schedules, blocked websites, pause the internet |
| Internet | Connection type, DNS choice, connect and disconnect, connection log |
| Repeater | Use another Wi-Fi as your internet source |
| Home network | Router address, address range, current leases, local names |
| Port forwarding | Open ports to one device, DMZ |
| Performance | Fast routing, smart queue, internet auto-recovery, DNS cache |
| Hotspot billing | Controls for the separate HotZone hotspot; it must be installed first |
| Security | Score with a fix for each problem, firewall protection |
| Diagnostics | Connection check, ping, traceroute, DNS, speed test, system log |
| Maintenance | Backup, restore, firmware upgrade, restart, reset |
| System | Password, appearance, name, time zone, SSH |
| About and help | Version, privacy, licences, credits, support report |

The **Basic / Advanced** button at the top shows extra settings. **Ctrl+K** searches settings and devices.

## 6. Keeping it safe

- Set a router password before turning on Wi-Fi.
- Use WPA2 or WPA3, and a different password for Wi-Fi and for the router.
- Download a backup from **Maintenance** after you finish setting up, and keep it private.
- Open ports and DMZ only when you need them.
- Use https://192.168.1.1/ when you type the password, so it is encrypted on your network. The firmware also
  answers on plain http://; your browser warns once, because the router makes its own certificate.

## 7. If something goes wrong

| Problem | What to do |
|---|---|
| No internet | **Diagnostics**, **Start check**: it names the step that fails |
| Forgot the password | With the router on, hold reset for about 10 seconds. This erases all settings |
| Page looks old | Press Ctrl+F5 |
| Cannot reach the page | Connect by cable and open http://192.168.1.1/ |
| Router does not start | Use OpenWrt failsafe mode or the Xiaomi MiWiFi repair tool ([steps](../R4AC-OpenWrt/README.md)) |

A factory reset keeps the interface, because it is part of the firmware.

## 8. Limits

English only. No VPN, dynamic DNS, ad blocklists, daily or monthly traffic history, per-device speed limits or
e-mail alerts yet. There is no USB port, mesh or 6 GHz on this hardware. See [SPEC.md](../SPEC.md).

Most actions have been tested in demo mode only. Please report problems on GitHub.

## 9. Credits and licence notes

Interface and firmware by [MeTariqul](https://github.com/MeTariqul). Built on [OpenWrt](https://openwrt.org/),
which is mainly GPL-2.0; anyone who shares the image must offer the matching source code. Not made or endorsed by
Xiaomi or OpenWrt. Use at your own risk.
