# R4AC Flasher

Windows app that installs and upgrades OpenWrt on the Xiaomi Mi Router 4A 100M Edition.

## Run

```powershell
pip install -r requirements.txt
```

```powershell
python main.py
```

Build a single `.exe` (output in `dist/`):

```powershell
python build.py
```

## Using it

1. Connect the PC to a LAN port on the router with a cable.
2. Set the PC address: `192.168.31.100/24` for a stock router, `192.168.1.10/24` for OpenWrt.
3. Open **Install and upgrade** and follow the five steps: connect, confirm model, download, back up, install.

A stock router needs root SSH first (for example OpenWRTInvasion, on supported stock versions only).
The download step needs internet as well as the router cable.

## Safety rules enforced in code

- Refuses anything that is not proven to be an MT7628 router, and the Gigabit edition.
- On OpenWrt, the router's own board name must match the chosen model.
- The download must match the checksum published by OpenWrt.
- Every partition copy must match the router's own checksum.
- The uploaded file is checked again on the router before writing.
- You must type `FLASH` or `UPGRADE`.
- Reconnecting or changing demo mode clears every earlier check.
- The installer writes only to `OS1` (first install) or through `sysupgrade`. There is no force option.

The **Tools** page also has a root command box for experts. It is not covered by these rules.

## Demo mode

Settings, then Demo mode. Address `192.168.31.1` acts as a stock router and `192.168.1.1` as OpenWrt.

## Tests

```powershell
python -m pytest
```

## Recovery

See the **Recovery** page in the app, or the router README.

## Credits

By [MeTariqul](https://github.com/MeTariqul).
