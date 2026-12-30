"""Router detection: stock vs OpenWrt, model, version."""
import re
import socket

from app import config, logger
from app.router import ssh


STOCK_IP = config.STOCK_IP
OPENWRT_IP = config.OPENWRT_IP


def probe_port(host, port, timeout=2):
    try:
        s = socket.socket()
        s.settimeout(timeout)
        s.connect((host, port))
        s.close()
        return True
    except Exception:
        return False


def detect_firmware_type(ssh_conn):
    """Return 'openwrt' or 'stock' or 'unknown' based on SSH output."""
    try:
        rc, out, err = ssh_conn.exec("cat /etc/openwrt_release 2>/dev/null")
        if "DISTRIB_ID" in out or "OpenWrt" in out:
            return "openwrt"
    except Exception:
        pass
    try:
        rc, out, err = ssh_conn.exec("uname -a 2>/dev/null; cat /proc/version 2>/dev/null")
        if "mips" in out.lower() or "mediatek" in out.lower():
            return "stock-ish"
    except Exception:
        pass
    return "unknown"


def read_openwrt_info(ssh_conn):
    info = {"type": "openwrt", "model": "Unknown", "version": "Unknown",
            "target": "Unknown", "arch": "Unknown", "hostname": "Unknown"}
    try:
        rc, out, _ = ssh_conn.exec("cat /etc/openwrt_release")
        for line in out.splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                v = v.strip().strip("'\"")
                if k == "DISTRIB_DESCRIPTION":
                    info["version"] = v
                elif k == "DISTRIB_TARGET":
                    info["target"] = v
                elif k == "DISTRIB_ARCH":
                    info["arch"] = v
                elif k == "DISTRIB_RELEASE":
                    info["release"] = v
    except Exception:
        pass
    try:
        rc, out, _ = ssh_conn.exec("cat /tmp/sysinfo/model 2>/dev/null || cat /proc/device-tree/model 2>/dev/null")
        if out.strip():
            info["model"] = out.strip()
    except Exception:
        pass
    try:
        rc, out, _ = ssh_conn.exec("hostname")
        if out.strip():
            info["hostname"] = out.strip()
    except Exception:
        pass
    return info


def read_stock_info(ssh_conn):
    info = {"type": "stock", "model": "Xiaomi Mi Router 4A 100M", "version": "Unknown",
            "firmware": "Unknown"}
    try:
        rc, out, _ = ssh_conn.exec("cat /etc/xiaoqiang_version 2>/dev/null; cat /usr/share/xiaoqiang/xiaoqiang_version 2>/dev/null")
        if out.strip():
            info["version"] = out.strip().splitlines()[0]
    except Exception:
        pass
    try:
        rc, out, _ = ssh_conn.exec("nvram get model 2>/dev/null; cat /proc/xiaoqiang/model 2>/dev/null")
        if out.strip():
            info["model"] = out.strip().splitlines()[0]
    except Exception:
        pass
    return info


def detect_variant(model_str, firmware_version, flash_chip):
    """Determine which OpenWrt image variant to use. Returns (variant, reason) or (None, reason)."""
    model = (model_str or "").lower()
    if "4a" not in model and "r4ac" not in model and "mi-router-4a" not in model:
        # be lenient: still allow if user confirms
        pass
    # Reject gigabit edition
    if "gigabit" in model or "r4a " in model or "mt7621" in model:
        return None, "This appears to be the Gigabit edition (R4A / MT7621). R4AC Flasher supports only the 100M edition."
    # We cannot auto-detect variant reliably; require confirmation
    return None, ("Variant cannot be auto-detected. Check the label, stock firmware version, "
                  "flash chip and the OpenWrt wiki, then select the variant manually.")


def find_ethernet_adapter():
    """Return a list of candidate adapter names/IPs on the PC."""
    import subprocess
    adapters = []
    try:
        out = subprocess.check_output(["ipconfig"], text=True, errors="replace")
    except Exception:
        return adapters
    current = None
    for line in out.splitlines():
        if "adapter" in line.lower():
            current = line.strip().rstrip(":")
            continue
        if current and "IPv4 Address" in line:
            ip = line.split(":")[-1].strip().split("(")[0].strip()
            adapters.append({"name": current, "ip": ip})
    return adapters


def probe_router_addresses():
    """Probe stock and OpenWrt addresses. Returns dict."""
    res = {}
    for label, ip in (("stock", STOCK_IP), ("openwrt", OPENWRT_IP)):
        res[ip] = {
            "label": label,
            "ping": _ping(ip),
            "ssh_22": probe_port(ip, 22),
            "http_80": probe_port(ip, 80),
        }
    return res


def _ping(host):
    import subprocess
    try:
        r = subprocess.run(["ping", "-n", "1", "-w", "1000", host],
                           capture_output=True, text=True, timeout=3)
        return r.returncode == 0 and "TTL=" in r.stdout.upper()
    except Exception:
        return False


def identify(ssh_conn, firmware_type):
    """Read what the router really is and decide whether it is safe to flash. Fails closed."""
    def read(cmd):
        try:
            return ssh_conn.exec(cmd)[1].strip()
        except Exception:
            return ""

    cpu = read("cat /proc/cpuinfo")
    board = read("cat /tmp/sysinfo/board_name 2>/dev/null")
    if firmware_type == "openwrt":
        info = read_openwrt_info(ssh_conn)
        version = info.get("release") or info["version"]
        model = info["model"]
    else:
        info = read_stock_info(ssh_conn)
        version = info["version"]
        match = re.search(r"^machine\s*:\s*(.+)$", cpu, re.M)
        model = match.group(1).strip() if match else info["model"]
    soc = re.search(r"MT76\w+", cpu)
    soc = soc.group(0) if soc else "Unknown"
    variant = None
    board_variant = board.replace("xiaomi,", "xiaomi_") if board else ""
    if board_variant in config.VARIANTS:
        variant = board_variant

    reason = ""
    if "MT7621" in soc or "gigabit" in model.lower():
        reason = "This is the Gigabit edition. Its firmware is different; flashing it with this app would brick it."
    elif not soc.startswith("MT7628"):
        reason = "Could not confirm an MT7628 processor, so this is not proven to be a supported router."
    elif firmware_type == "openwrt" and not variant:
        reason = "OpenWrt reports the board '%s', which is not a Mi Router 4A 100M." % (board or "unknown")
    elif firmware_type == "unknown":
        reason = "The firmware on this router could not be recognised."
    return {"model": model, "soc": soc, "version": version, "board": board,
            "variant": variant, "supported": not reason, "reason": reason}
