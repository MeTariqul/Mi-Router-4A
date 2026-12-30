#!/bin/bash
# One-command build for R4AC custom firmware. Run in WSL/Linux with OpenWrt ImageBuilder extracted.
# Usage: ./build.sh /path/to/imagebuilder [profile]
set -e

HERE="$(cd "$(dirname "$0")" && pwd)"
IB="${1:-$HOME/imagebuilder}"
# Confirm your variant (label, stock firmware, flash chip) BEFORE building:
#   xiaomi_mi-router-4a-100m | xiaomi_mi-router-4a-100m-intl | xiaomi_mi-router-4a-100m-intl-v2
PROFILE="${2:-xiaomi_mi-router-4a-100m-intl}"
OUT="$HERE/output"

if [ ! -d "$IB" ]; then
  echo "ImageBuilder not found at $IB"
  echo "Download it from https://downloads.openwrt.org/releases/<version>/targets/ramips/mt76x8/"
  exit 1
fi

# Assemble the files that go into the image: system files plus the web interface (without demo data).
# The image tools fail on folder names with spaces, so work in temporary folders and copy the result back.
FILES="$(mktemp -d)"
BIN="$(mktemp -d)"
trap 'rm -rf "$FILES" "$BIN"' EXIT
cp -r "$HERE/overlay/." "$FILES/"
mkdir -p "$FILES/www"
cp -r "$HERE/web/." "$FILES/www/"
rm -f "$FILES/www/js/mock.js"
find "$FILES" -type f -exec sed -i 's/\r$//' {} +
chmod 755 "$FILES"/usr/sbin/r4ac-* "$FILES"/www/cgi-bin/luci "$FILES"/etc/uci-defaults/*

EXTRA=""
if [ -f "$HERE/modules.conf" ]; then
  . <(sed 's/\r$//' "$HERE/modules.conf")
  [ "$SQM" = "1" ] && EXTRA="$EXTRA sqm-scripts"
  [ "$ZRAM" = "1" ] && EXTRA="$EXTRA zram-swap"
  [ "$WOL" = "1" ] && EXTRA="$EXTRA etherwake"
  [ "$WIREGUARD" = "1" ] && EXTRA="$EXTRA kmod-wireguard wireguard-tools"
  [ "$DDNS" = "1" ] && EXTRA="$EXTRA ddns-scripts"
  [ "$ADBLOCK" = "1" ] && EXTRA="$EXTRA adblock"
fi

mkdir -p "$OUT"
make -C "$IB" image \
  PROFILE="$PROFILE" \
  PACKAGES="px5g-mbedtls libustream-mbedtls ca-bundle uhttpd uhttpd-mod-ubus rpcd rpcd-mod-file rpcd-mod-iwinfo rpcd-mod-luci rpcd-mod-ucode cgi-io iwinfo $EXTRA" \
  FILES="$FILES" \
  BIN_DIR="$BIN"

cp -r "$BIN/." "$OUT/"

echo "Build done. Images are in $OUT"
ls -lh "$OUT"
