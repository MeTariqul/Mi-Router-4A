# Sharing the built firmware (.bin) on GitHub

This project keeps **source in the repository** and **built binaries in GitHub Releases**.

## Why the .bin is not committed

`.gitignore` blocks it on purpose:

```
# Build output and caches (attach firmware to a GitHub release instead)
R4AC-OpenWrt/output/
dist/
*.bin
*.exe
```

- Every rebuild would add another ~5.8 MB to the repository **forever** (git history never shrinks).
- People would clone old, wrong images instead of the current one.
- A release page shows one clear "latest" download, with the checksum and the flashing steps next to it.

So: **never `git add` an image**. Publish it as a release asset instead.

## What one release contains

| Asset | Why |
|---|---|
| `*-squashfs-sysupgrade.bin` | The file people flash (the only required one) |
| `sha256sums` | Let people verify the download in one command |
| `*.manifest` | The exact package list of that build (optional but useful) |
| `R4AC-Flasher-*.zip` or `.exe` | Only if you also want to share the Windows installer |

Everything else (source, docs, tests) is already in the repository.

---

## 1. Build the image

In PowerShell, from the repository root:

```powershell
wsl bash ./make-image.sh xiaomi_mi-router-4a-100m
```

Use the profile that matches **your** router — see "STEP 0" in the
[router README](../R4AC-OpenWrt/README.md). The script prints the image name and its SHA-256.

Current example output (OpenWrt 24.10.5, China profile):

```
openwrt-24.10.5-ramips-mt76x8-xiaomi_mi-router-4a-100m-squashfs-sysupgrade.bin
479a69c527975a531d796c0adaca61dc824fac6282459e12add4f9286a661af1
```

Record that hash — it goes into the release notes.

## 2. Check before publishing

- [ ] Image exists in `R4AC-OpenWrt/output/` and ends in `-sysupgrade.bin`.
- [ ] Profile matches the router label and `cat /tmp/sysinfo/board_name`.
- [ ] `sha256sum output/*sysupgrade.bin` matches what the build printed.
- [ ] The image was flashed and booted on real hardware (see the test checklist).
- [ ] Nothing private is staged: `git status` shows no `CONTEXT.md`, `PRODUCT_PLAN.md`,
      `backups/`, `.env*`, `*.bat` or `HotZone/` files.

## 3. Commit and tag

```powershell
git add -A
git commit -m "Release: <what changed>"
git tag -a v1.0.0 -m "R4AC v1.0.0 - OpenWrt 24.10.5 - xiaomi_mi-router-4a-100m"
git push origin main --follow-tags
```

Tag format: `v<version>` (for example `v1.0.0`, `v1.0.1`). The OpenWrt version and the
profile go in the title and the notes, not in the tag.

## 4. Create the release and upload

### Option A — browser (no tools needed)

1. Open https://github.com/MeTariqul/Mi-Router-4A/releases/new
2. **Choose a tag** → `v1.0.0`, **Target: main**.
3. Title: `R4AC v1.0.0 — OpenWrt 24.10.5 (xiaomi_mi-router-4a-100m)`.
4. Paste the release notes (template below).
5. **Attach binaries** → drag in `R4AC-OpenWrt/output/*-sysupgrade.bin`,
   `output/sha256sums` and `output/*.manifest`.
6. **Publish release**.

### Option B — command line

```powershell
cd R4AC-OpenWrt/output
gh release create v1.0.0 `
  --title "R4AC v1.0.0 — OpenWrt 24.10.5 (xiaomi_mi-router-4a-100m)" `
  --notes-file NOTES.md `
  *-sysupgrade.bin sha256sums *.manifest
```

`gh` asks you to sign in the first time. Without `gh`, use Option A — it is just as fast.

## 5. Release notes template

```markdown
## R4AC v1.0.0

Based on OpenWrt **24.10.5** · profile **xiaomi_mi-router-4a-100m**

### Which file do I need?
`openwrt-24.10.5-ramips-mt76x8-xiaomi_mi-router-4a-100m-squashfs-sysupgrade.bin`

Only for the **Xiaomi Mi Router 4A 100M Edition** (MT7628). Never flash it on the
Gigabit R4A (MT7621) — that bricks the router.

### Verify the download
    sha256sum -c sha256sums      # Linux / macOS / WSL
    Get-FileHash <file> -Algorithm SHA256     # Windows

Expected:
    479a69c527975a531d796c0adaca61dc824fac6282459e12add4f9286a661af1

### Install
Upgrading an existing OpenWrt router: see "d) Upgrading from existing OpenWrt".
First install from Xiaomi stock: see "c) First install from Xiaomi stock firmware".
Both are in the repository README. Back up your settings first.

### Changes
- …

### Known limitations
- …
```

## 6. After publishing

- The download link everyone uses is
  **https://github.com/MeTariqul/Mi-Router-4A/releases/latest**
- Add that link to the repository README and to any forum post.
- Keep old releases: people on older OpenWrt still need the matching image.
- When a new OpenWrt release comes out, rebuild, re-tag, and say so in the notes —
  the profile names can change between OpenWrt versions, so re-check STEP 0.

## Optional: build the flasher too

```powershell
python R4AC-Flasher/build.py      # writes dist/R4AC-Flasher.exe (or a folder)
```

Zip `dist/R4AC-Flasher*` and attach it to the same release if you want to share the
Windows installer. `dist/` is gitignored for the same reason as `output/`.

## Rules that must not change

1. **Never commit `*.bin`, `*.exe`, `output/` or `dist/`** — releases only.
2. **Never publish an image you have not booted on real hardware.**
3. **Always publish the SHA-256** next to the file.
4. **Say the exact profile** in the title; a wrong-profile image can brick a router.
5. **Never publish private files** (`CONTEXT.md`, `PRODUCT_PLAN.md`, `backups/`,
   `.env*`, `HotZone/`) — they stay gitignored.
