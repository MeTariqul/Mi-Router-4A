"""Backup router partitions (mtd) and OpenWrt settings."""
import hashlib
import os
import re

MTD_LINE = re.compile(r'mtd(\d+):\s+([0-9a-fA-F]+)\s+([0-9a-fA-F]+)\s+"([^"]+)"')
CHECKSUM_FILE = "checksums.sha256"


def hash_file(path, algorithm="sha256"):
    h = hashlib.new(algorithm)
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def list_mtd(ssh_conn):
    rc, out, err = ssh_conn.exec("cat /proc/mtd")
    if rc != 0 or "mtd" not in out.lower():
        raise RuntimeError("Unexpected /proc/mtd output: %s" % out)
    parts = []
    for line in out.splitlines():
        m = MTD_LINE.match(line.strip())
        if m:
            parts.append({"dev": "mtd" + m.group(1), "size": int(m.group(2), 16),
                          "erasesize": int(m.group(3), 16), "name": m.group(4)})
    return parts


def validate_mtd_layout(parts):
    """Ensure expected partitions exist. Returns (ok, message)."""
    names = {p["name"] for p in parts}
    if not any(n.lower() in ("u-boot", "bootloader", "boot") for n in names):
        return False, "Bootloader partition not found in /proc/mtd"
    if not any(n.lower() in ("factory", "radio", "art") for n in names):
        return False, "Factory (Wi-Fi calibration) partition not found in /proc/mtd"
    if not names & {"OS1", "firmware", "linux"}:
        return False, "No OS/firmware partition found in /proc/mtd"
    return True, "OK"


def router_md5(ssh_conn, path):
    """md5 is used for transfer integrity because stock firmware may lack sha256sum."""
    rc, out, err = ssh_conn.exec("md5sum %s" % path, timeout=180)
    m = re.match(r"([0-9a-f]{32})\b", out.strip())
    if rc != 0 or not m:
        raise RuntimeError("Cannot checksum %s on the router: %s" % (path, err or out))
    return m.group(1)


def backup_all_partitions(ssh_conn, backup_dir, progress=None):
    """Copy every mtd partition to the PC and compare each with the router's own checksum.

    Data is streamed, so nothing is written to the router's small RAM disk.
    """
    os.makedirs(backup_dir, exist_ok=True)
    parts = list_mtd(ssh_conn)
    ok, msg = validate_mtd_layout(parts)
    if not ok:
        raise RuntimeError(msg)
    results = []
    for index, p in enumerate(parts):
        if progress:
            progress(index, len(parts), p["name"])
        safe = re.sub(r"[^A-Za-z0-9_.-]", "_", p["name"])
        local = os.path.join(backup_dir, "%s_%s.bin" % (p["dev"], safe))
        device = "/dev/%s" % p["dev"]
        for _attempt in range(3):  # writable partitions can change while being read
            expected = router_md5(ssh_conn, device)
            ssh_conn.exec_to_file("cat %s" % device, local)
            if hash_file(local, "md5") == expected:
                break
        else:
            raise RuntimeError("Copy of %s does not match the router. Backup is not trustworthy." % p["name"])
        results.append({"dev": p["dev"], "name": p["name"], "path": local,
                        "sha256": hash_file(local), "size": os.path.getsize(local)})
    with open(os.path.join(backup_dir, CHECKSUM_FILE), "w", encoding="utf-8") as f:
        for r in results:
            f.write("%s  %s\n" % (r["sha256"], os.path.basename(r["path"])))
    return results


def backup_openwrt_settings(ssh_conn, backup_dir):
    """Use sysupgrade -b to back up OpenWrt settings."""
    os.makedirs(backup_dir, exist_ok=True)
    remote = "/tmp/backup.tar.gz"
    local = os.path.join(backup_dir, "openwrt_settings_backup.tar.gz")
    rc, out, err = ssh_conn.exec("sysupgrade -b %s 2>&1" % remote)
    if rc != 0:
        raise RuntimeError("sysupgrade -b failed: %s %s" % (out, err))
    ssh_conn.get_file(remote, local)
    ssh_conn.exec("rm -f %s" % remote)
    return {"path": local, "sha256": hash_file(local)}


def verify_backup_checksums(backup_dir):
    """Check the files on the PC still match checksums.sha256. Returns (ok, messages)."""
    cpath = os.path.join(backup_dir, CHECKSUM_FILE)
    if not os.path.exists(cpath):
        return False, ["%s not found" % CHECKSUM_FILE]
    msgs, ok = [], True
    with open(cpath, encoding="utf-8") as f:
        for line in f:
            parts = line.split()
            if len(parts) != 2:
                continue
            expected, name = parts
            # a checksums file must only ever name files inside this folder
            if name in (".", "..") or os.path.basename(name) != name or os.path.isabs(name):
                ok = False
                msgs.append("SKIPPED unsafe name in %s: %s" % (CHECKSUM_FILE, name))
                continue
            path = os.path.join(backup_dir, name)
            if not os.path.exists(path):
                ok = False
                msgs.append("MISSING %s" % name)
            elif hash_file(path) == expected:
                msgs.append("OK %s" % name)
            else:
                ok = False
                msgs.append("MISMATCH %s" % name)
    if not msgs:
        return False, ["%s is empty" % CHECKSUM_FILE]
    return ok, msgs
