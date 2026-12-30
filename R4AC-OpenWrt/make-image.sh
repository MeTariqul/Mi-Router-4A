#!/bin/bash
# Builds firmware with the R4AC interface inside it, so it survives a factory reset.
# Run in Linux or WSL:  bash make-image.sh <profile> [openwrt-version]
# Downloads the official OpenWrt ImageBuilder and checks it against OpenWrt's published checksum.
set -e
# The Windows PATH that WSL inherits contains spaces, which breaks the OpenWrt build.
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

HERE="$(cd "$(dirname "$0")" && pwd)"
PROFILE="$1"
case "$PROFILE" in
  xiaomi_mi-router-4a-100m|xiaomi_mi-router-4a-100m-intl|xiaomi_mi-router-4a-100m-intl-v2) ;;
  *)
    echo "Usage: bash make-image.sh <profile> [openwrt-version]"
    echo "Profiles: xiaomi_mi-router-4a-100m  xiaomi_mi-router-4a-100m-intl  xiaomi_mi-router-4a-100m-intl-v2"
    echo "Ask your router which one it is:  ssh root@192.168.1.1 cat /tmp/sysinfo/board_name"
    exit 1 ;;
esac

missing=""
for tool in make gcc g++ gawk unzip file wget python3 zstd rsync; do
  command -v "$tool" >/dev/null || missing="yes"
done
if [ -n "$missing" ]; then
  echo "Installing the build tools (asks for your Linux password)..."
  sudo apt-get update
  sudo apt-get install -y build-essential file gawk gettext git libncurses-dev libssl-dev python3 rsync unzip wget xsltproc zlib1g-dev zstd
fi

SITE=https://downloads.openwrt.org/releases
VERSION="$2"
if [ -z "$VERSION" ]; then
  VERSION="$(wget -qO- "$SITE/" | grep -oE 'href="[0-9]+\.[0-9]+\.[0-9]+/"' | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | sort -V | tail -1)"
fi
[ -n "$VERSION" ] || { echo "Could not read the OpenWrt release list. Check your internet connection."; exit 1; }

NAME="openwrt-imagebuilder-$VERSION-ramips-mt76x8.Linux-x86_64"
WORK="$HOME/r4ac-build"
mkdir -p "$WORK"
# Newer Ubuntu replaces "install" with a rewrite that OpenWrt refuses; use GNU's, for this build only.
if ! install --version 2>/dev/null | grep -q GNU && command -v gnuinstall >/dev/null; then
  mkdir -p "$WORK/bin"
  ln -sf "$(command -v gnuinstall)" "$WORK/bin/install"
  export PATH="$WORK/bin:$PATH"
fi
cd "$WORK"
wget -qO sha256sums "$SITE/$VERSION/targets/ramips/mt76x8/sha256sums"
grep -E "[ *]$NAME\.tar\.zst\$" sha256sums > expected || { echo "No ImageBuilder for OpenWrt $VERSION."; exit 1; }
if ! sha256sum -c expected >/dev/null 2>&1; then
  echo "Downloading ImageBuilder $VERSION..."
  wget -O "$NAME.tar.zst" "$SITE/$VERSION/targets/ramips/mt76x8/$NAME.tar.zst"
  sha256sum -c expected
  rm -rf "$NAME"
fi
[ -d "$NAME" ] || tar --zstd -xf "$NAME.tar.zst"

rm -f "$HERE"/output/*.bin
bash "$HERE/build.sh" "$WORK/$NAME" "$PROFILE"

echo
echo "Install the file ending in sysupgrade.bin. Its SHA-256, which the router page asks for:"
cd "$HERE/output" && sha256sum ./*sysupgrade.bin
