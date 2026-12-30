# R4AC: router firmware, interface and installer

**The one and only English firmware for this router.** [Read the user guide](docs/USER_GUIDE.md).

A simple, modern web interface and ready-to-build OpenWrt firmware for the
**Xiaomi Mi Router 4A 100M Edition** (MT7628, 64 MB RAM, 16 MB flash). Not for the Gigabit edition.

By **[MeTariqul](https://github.com/MeTariqul)**

| Folder or file | What it is |
|---|---|
| [R4AC-OpenWrt](R4AC-OpenWrt/README.md) | Web interface that runs on the router, and the firmware build scripts |
| [R4AC-Flasher](R4AC-Flasher/README.md) | Windows app that installs and upgrades OpenWrt, with enforced safety checks |
| [SPEC.md](SPEC.md) | Page-by-page specification: what is built and what is not |
| [docs/RELEASING.md](docs/RELEASING.md) | How built firmware (.bin) files are shared: GitHub Releases, checksums, notes |

## Features

Live dashboard, device list and blocking, Wi-Fi with guest network and QR codes, family schedules and website
blocking, internet setup (DHCP, PPPoE, fixed), repeater mode, port forwarding and DMZ, smart queue, security
check, speed test, diagnostics, backup and checked firmware upgrade. It works without a cloud account, and the
firmware contains no LuCI web interface.

## Quick start

Try the interface without a router:

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory R4AC-OpenWrt/web
```

Then open http://localhost:8765/?mock

Copy it to a router that already runs OpenWrt, or build a firmware image: see the
[router README](R4AC-OpenWrt/README.md).

## Download a ready-made image

Built firmware is **not** stored in this repository. It is published on the
**[Releases page](https://github.com/MeTariqul/Mi-Router-4A/releases/latest)**, where each
version lists the file, its SHA-256 checksum and the flashing steps.

```powershell
# after downloading
Get-FileHash openwrt-*-squashfs-sysupgrade.bin -Algorithm SHA256
```

To publish your own build, follow [docs/RELEASING.md](docs/RELEASING.md).

## Tests

```powershell
node --test R4AC-OpenWrt/tests/*.js
```

```powershell
python -m pytest R4AC-Flasher
```

## Status

The firmware has been installed on a real Mi Router 4A 100M (OpenWrt 24.10.5): it starts, serves the interface
and reaches the internet. Most actions, including Wi-Fi changes, the password change and factory reset, have
only been tried in demo mode: work through the checklist in the router README.

Flashing can brick a router. You use this at your own risk. This project is not made or endorsed by Xiaomi or
OpenWrt. Images contain OpenWrt, which is mainly GPL-2.0.
