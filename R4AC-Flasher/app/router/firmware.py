"""Firmware download from downloads.openwrt.org with SHA-256 verification."""
import hashlib
import json
import os
import re
import urllib.request

from app import config, logger

OPENWRT_DOWNLOADS = "https://downloads.openwrt.org"
# We query the releases directory listing to find latest stable
RELEASES_INDEX = OPENWRT_DOWNLOADS + "/releases/"


def fetch_latest_stable_release():
    """Return latest stable release version string, e.g. '24.10.5'."""
    try:
        with urllib.request.urlopen(RELEASES_INDEX, timeout=20) as r:
            html = r.read().decode("utf-8", "replace")
    except Exception as e:
        raise RuntimeError("Cannot fetch releases index: %s" % e)
    # find version directories like 24.10.5/
    versions = set(re.findall(r'href="(\d+\.\d+\.\d+)/"', html))
    if not versions:
        # fallback: try directory listing of root
        raise RuntimeError("No release versions found")
    # sort by version tuple
    def key(v):
        return tuple(int(x) for x in v.split("."))
    stable = sorted(versions, key=key)[-1]
    logger.logger.info("Latest stable release: %s", stable)
    return stable


def firmware_url(release, target, variant_filename):
    return "%s/releases/%s/targets/%s/%s" % (OPENWRT_DOWNLOADS, release, target, variant_filename)


def sha256sums_url(release, target):
    return "%s/releases/%s/targets/%s/sha256sums" % (OPENWRT_DOWNLOADS, release, target)


def download(url, dest, progress=None):
    """Download to a temporary file first, so a broken download never looks complete."""
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with urllib.request.urlopen(url, timeout=60) as r:
        total = int(r.headers.get("Content-Length", 0))
        done = 0
        with open(dest + ".part", "wb") as f:
            while True:
                chunk = r.read(65536)
                if not chunk:
                    break
                f.write(chunk)
                done += len(chunk)
                if progress:
                    progress(done, total)
    if total and done != total:
        raise RuntimeError("Download incomplete (%d of %d bytes)" % (done, total))
    os.replace(dest + ".part", dest)
    return dest


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_expected_sha256(release, target, filename):
    url = sha256sums_url(release, target)
    with urllib.request.urlopen(url, timeout=30) as r:
        text = r.read().decode("utf-8", "replace")
    for line in text.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[1].lstrip("*") == filename:
            return parts[0]
    raise RuntimeError("Checksum for %s not found in sha256sums" % filename)


def verify_firmware(path, expected_sha256):
    actual = sha256_file(path)
    return actual == expected_sha256, actual, expected_sha256
