"""Flashing safeguards and commands."""
from app import config, logger
from app.router import backup as backupmod


def is_forbidden_partition(name):
    return name.lower() in {p.lower() for p in config.FORBIDDEN_PARTITIONS}


def check_mtd_layout(ssh_conn):
    """First install writes to OS1, so the stock layout must have exactly that partition."""
    parts = backupmod.list_mtd(ssh_conn)
    ok, msg = backupmod.validate_mtd_layout(parts)
    os1 = next((p for p in parts if p["name"] == "OS1"), None)
    if os1 is None:
        ok, msg = False, "No OS1 partition. This is not the Xiaomi stock layout."
    return ok, msg, parts, os1


def preflash_checks(variant_confirmed, checksum_ok, backup_verified, typed_confirmation,
                    expected_text="FLASH"):
    errors = []
    if not variant_confirmed:
        errors.append("Router variant not confirmed")
    if not checksum_ok:
        errors.append("Firmware checksum not verified")
    if not backup_verified:
        errors.append("Verified backup not present")
    if typed_confirmation != expected_text:
        errors.append("Typed confirmation does not match '%s'" % expected_text)
    return len(errors) == 0, errors


def upload_verified(ssh_conn, firmware_local, remote, progress=None):
    """Upload the image and refuse to continue unless the router's copy is identical."""
    ssh_conn.put_file(firmware_local, remote, progress=progress)
    if backupmod.router_md5(ssh_conn, remote) != backupmod.hash_file(firmware_local, "md5"):
        ssh_conn.exec("rm -f %s" % remote)
        raise RuntimeError("The file on the router is different from the file on this PC. Nothing was flashed.")


def _run_and_reboot(ssh_conn, cmd, what):
    """Run a command that reboots the router. A dropped connection is expected, not a failure."""
    logger.log_command(cmd)
    rc, out, err = ssh_conn.exec_rebooting(cmd, timeout=300)
    if rc not in (0, -1):
        raise RuntimeError("%s failed: %s %s" % (what, out, err))


def first_install_flash(ssh_conn, firmware_local, progress=None):
    """Upload to /tmp, verify on the router, then write to OS1."""
    ok, msg, _parts, _os1 = check_mtd_layout(ssh_conn)
    if not ok:
        raise RuntimeError(msg)
    remote = "/tmp/firmware.bin"
    upload_verified(ssh_conn, firmware_local, remote, progress)
    _run_and_reboot(ssh_conn, "mtd -e OS1 -r write %s OS1" % remote, "mtd write")
    return True


def upgrade(ssh_conn, firmware_local, progress=None):
    """sysupgrade flow: upload, verify, test, then apply (settings are kept)."""
    remote = "/tmp/upgrade.bin"
    upload_verified(ssh_conn, firmware_local, remote, progress)
    rc, out, err = ssh_conn.exec("sysupgrade -T %s 2>&1" % remote, timeout=120)
    if rc != 0:
        raise RuntimeError("sysupgrade -T failed: %s %s" % (out, err))
    _run_and_reboot(ssh_conn, "sysupgrade %s 2>&1" % remote, "sysupgrade")
    return True
