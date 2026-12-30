"""Main application controller exposing API to the webview."""
import os
import re
import threading
import time

from app import config, logger
from app.router import ssh as sshmod, detect, backup, firmware, flash, tools, dashboard
from app.demo import demo_ssh

# Everything learned about one router. Cleared whenever the router or mode changes,
# so a check passed for one device can never unlock flashing another.
SESSION = {
    "connected": False,
    "host": None,
    "firmware_type": None,  # 'stock' / 'openwrt' / 'unknown'
    "identity": None,
    "variant": None,
    "variant_confirmed": False,
    "backup_verified": False,
    "backup_dir": None,
    "release": None,
    "last_firmware": None,
    "sha256": None,
    "checksum_ok": False,
    "flashed": False,
}
STATE = {**SESSION, "ssh": None, "demo": bool(config.get("demo_mode", False)),
         "busy": None, "progress": None, "logs": []}

_lock = threading.Lock()
_job = threading.Lock()


def _reset_session():
    ssh = STATE["ssh"]
    if ssh:
        try:
            ssh.disconnect()
        except Exception:
            pass
    STATE.update(SESSION)
    STATE["ssh"] = None


def _log(msg):
    with _lock:
        STATE["logs"].append({"ts": time.strftime("%H:%M:%S"), "msg": msg})
        STATE["logs"] = STATE["logs"][-500:]
    logger.logger.info(msg)


def _progress(label, done=None, total=None):
    STATE["progress"] = {"label": label, "percent": int(done * 100 / total) if total else None}


def _fail(msg):
    return {"ok": False, "error": str(msg)}


class Api:
    def _exclusive(self, label, fn):
        """Only one long operation at a time, so a flash cannot be started twice."""
        if not _job.acquire(blocking=False):
            return _fail("Another operation is still running: %s" % STATE["busy"])
        STATE["busy"] = label
        _progress(label)
        try:
            return fn()
        except Exception as e:
            _log("%s failed: %s" % (label, e))
            return _fail(e)
        finally:
            STATE["busy"] = STATE["progress"] = None
            _job.release()

    def get_state(self):
        state = {k: STATE[k] for k in list(SESSION) + ["demo", "busy", "progress"]}
        state["theme"] = config.get("theme", "light")
        state["version"] = config.VERSION
        state["variants"] = config.VARIANTS
        state["expert_shell"] = bool(config.get("expert_shell", False))
        state["last_firmware"] = os.path.basename(STATE["last_firmware"]) if STATE["last_firmware"] else None
        return state

    def set_expert_shell(self, enabled):
        """The SSH box runs arbitrary commands as root, so it is off until asked for."""
        config.set("expert_shell", bool(enabled))
        _log("SSH command box %s" % ("enabled" if enabled else "disabled"))
        return {"ok": True}

    def set_demo(self, enabled):
        if STATE["busy"]:
            return _fail("Wait for the current operation to finish")
        STATE["demo"] = bool(enabled)
        config.set("demo_mode", STATE["demo"])
        _reset_session()
        _log("Demo mode %s" % ("enabled" if enabled else "disabled"))
        return {"ok": True}

    def set_theme(self, theme):
        config.set("theme", "dark" if theme == "dark" else "light")
        return True

    # ---------- connection ----------
    def scan(self):
        if STATE["demo"]:
            return {"ok": True, "adapters": [{"name": "Demo Ethernet", "ip": "192.168.31.100"}],
                    "probes": {ip: {"label": label, "ping": True, "ssh_22": True, "http_80": True}
                               for ip, label in ((config.STOCK_IP, "stock"), (config.OPENWRT_IP, "openwrt"))}}
        return {"ok": True, "adapters": detect.find_ethernet_adapter(), "probes": detect.probe_router_addresses()}

    def connect(self, host, password="", key_file=None):
        host = (host or "").strip()
        if not re.match(r"^[A-Za-z0-9.-]+$", host):
            return _fail("Enter a router address, such as 192.168.31.1")

        def run():
            _reset_session()
            ssh = demo_ssh.DemoSSH() if STATE["demo"] else sshmod.RouterSSH()
            ssh.connect(host, user="root", password=password, key_file=key_file,
                        timeout=config.get("ssh_timeout", 15))
            STATE.update(ssh=ssh, connected=True, host=host)
            ft = detect.detect_firmware_type(ssh)
            ft = "stock" if ft == "stock-ish" else ft
            identity = detect.identify(ssh, ft)
            STATE.update(firmware_type=ft, identity=identity, variant=identity["variant"])
            _log("Connected to %s: %s, %s firmware" % (host, identity["model"], ft))
            return {"ok": True, "firmware_type": ft, "identity": identity}

        return self._exclusive("Connecting", run)

    def disconnect(self):
        if STATE["busy"]:
            return _fail("Wait for the current operation to finish")
        _reset_session()
        _log("Disconnected")
        return {"ok": True}

    def _ready(self):
        if not STATE["connected"]:
            raise RuntimeError("Not connected to a router")
        identity = STATE["identity"]
        if not identity or not identity["supported"]:
            raise RuntimeError(identity["reason"] if identity else "Router not identified")

    # ---------- firmware ----------
    def confirm_variant(self, variant):
        if variant not in config.VARIANTS:
            return _fail("Unknown variant")
        known = STATE["identity"] and STATE["identity"]["variant"]
        if known and variant != known:
            return _fail("The router reports that it is %s. Choose that variant." % known)
        if variant != STATE["variant"]:
            STATE.update(release=None, last_firmware=None, sha256=None, checksum_ok=False)
        STATE.update(variant=variant, variant_confirmed=True)
        _log("Variant confirmed: %s" % variant)
        return {"ok": True}

    def download_firmware(self):
        def run():
            if not STATE["variant_confirmed"]:
                raise RuntimeError("Confirm the router variant first")
            variant = STATE["variant"]
            STATE.update(last_firmware=None, checksum_ok=False)
            if STATE["demo"]:
                release = "25.12.0"
                dest = os.path.join(config.get("firmware_dir"), "demo-" + config.image_name(release, variant))
                with open(dest, "wb") as f:
                    f.write(b"demo firmware, not a real image\n" * 512)
                for i in range(1, 11):
                    _progress("Downloading (simulated)", i, 10)
                    time.sleep(0.1)
                actual = backup.hash_file(dest)
            else:
                release = firmware.fetch_latest_stable_release()
                name = config.image_name(release, variant)
                dest = os.path.join(config.get("firmware_dir"), name)
                expected = firmware.fetch_expected_sha256(release, config.TARGET, name)
                _log("Downloading %s" % name)
                firmware.download(firmware.firmware_url(release, config.TARGET, name), dest,
                                  lambda d, t: _progress("Downloading OpenWrt " + release, d, t))
                ok, actual, _ = firmware.verify_firmware(dest, expected)
                if not ok:
                    os.remove(dest)
                    raise RuntimeError("Checksum mismatch. The download was deleted.")
            STATE.update(release=release, last_firmware=dest, sha256=actual, checksum_ok=True)
            _log("Firmware %s verified" % release)
            return {"ok": True, "release": release, "sha256": actual}

        return self._exclusive("Downloading firmware", run)

    # ---------- backups ----------
    def backup_partitions(self):
        def run():
            self._ready()
            prefix = "demo_" if STATE["demo"] else ""
            folder = os.path.join(config.get("backup_dir"), prefix + time.strftime("%Y%m%d_%H%M%S"))
            STATE["backup_verified"] = False
            res = backup.backup_all_partitions(
                STATE["ssh"], folder, lambda i, n, name: _progress("Copying and checking %s" % name, i, n))
            ok, msgs = backup.verify_backup_checksums(folder)
            STATE.update(backup_dir=folder, backup_verified=ok)
            if not ok:
                raise RuntimeError("; ".join(msgs))
            _log("Verified backup of %d partitions saved to %s" % (len(res), folder))
            return {"ok": True, "dir": folder, "partitions": res}

        return self._exclusive("Backing up", run)

    def backup_settings(self):
        def run():
            self._ready()
            if STATE["firmware_type"] != "openwrt":
                raise RuntimeError("Settings backup needs OpenWrt on the router")
            folder = STATE["backup_dir"] or os.path.join(config.get("backup_dir"), time.strftime("%Y%m%d_%H%M%S"))
            res = backup.backup_openwrt_settings(STATE["ssh"], folder)
            _log("Settings backup saved: %s" % res["path"])
            return {"ok": True, "result": res}

        return self._exclusive("Backing up settings", run)

    def list_backups(self):
        root = config.get("backup_dir")
        out = []
        for name in sorted(os.listdir(root), reverse=True) if os.path.isdir(root) else []:
            folder = os.path.join(root, name)
            if not os.path.isdir(folder):
                continue
            files = [os.path.join(folder, f) for f in os.listdir(folder)]
            out.append({"name": name, "files": len(files), "size": sum(os.path.getsize(f) for f in files),
                        "checksums": os.path.exists(os.path.join(folder, backup.CHECKSUM_FILE))})
        return out

    def _backup_path(self, name):
        if name not in [b["name"] for b in self.list_backups()]:
            raise ValueError("Unknown backup")
        return os.path.join(config.get("backup_dir"), name)

    def verify_backup(self, name):
        try:
            ok, msgs = backup.verify_backup_checksums(self._backup_path(name))
            return {"ok": ok, "messages": msgs}
        except Exception as e:
            return _fail(e)

    def open_folder(self, name=None):
        try:
            os.startfile(self._backup_path(name) if name else config.get("backup_dir"))
            return {"ok": True}
        except Exception as e:
            return _fail(e)

    # ---------- flashing ----------
    def _flash(self, mode, typed_confirmation):
        word = "FLASH" if mode == "stock" else "UPGRADE"

        def run():
            self._ready()
            if STATE["firmware_type"] != mode:
                raise RuntimeError("First install needs Xiaomi stock firmware" if mode == "stock"
                                   else "Upgrade needs a router that already runs OpenWrt")
            ok, errors = flash.preflash_checks(
                STATE["variant_confirmed"], STATE["checksum_ok"],
                STATE["backup_verified"], typed_confirmation, word)
            if not ok:
                raise RuntimeError("; ".join(errors))
            path = STATE["last_firmware"]
            if not path or backup.hash_file(path) != STATE["sha256"]:
                STATE["checksum_ok"] = False
                raise RuntimeError("The firmware file changed or is missing. Download it again.")
            action = flash.first_install_flash if mode == "stock" else flash.upgrade
            action(STATE["ssh"], path, progress=lambda d, t: _progress("Uploading to the router", d, t))
            _log("Flash command sent. The router is restarting.")
            _reset_session()
            STATE["flashed"] = True
            return {"ok": True}

        return self._exclusive("Flashing. Do not unplug anything", run)

    def first_install(self, typed_confirmation):
        return self._flash("stock", typed_confirmation)

    def upgrade(self, typed_confirmation):
        return self._flash("openwrt", typed_confirmation)

    # ---------- tools ----------
    def run_tool(self, tool, host):
        run = {"ping": tools.run_ping, "trace": tools.run_traceroute, "dns": tools.run_dns}.get(tool)
        if not run:
            return _fail("Unknown tool")
        # the host goes into a shell command on the router, so only allow address characters
        if not re.match(r"^[A-Za-z0-9][A-Za-z0-9.:-]*$", host or ""):
            return _fail("Enter a host name or IP address")
        if not STATE["connected"]:
            return _fail("Not connected")
        try:
            rc, out = run(STATE["ssh"], host)
            return {"ok": True, "rc": rc, "output": out}
        except Exception as e:
            return _fail(e)

    def ssh_exec(self, cmd):
        if not STATE["connected"]:
            return _fail("Not connected")
        if not config.get("expert_shell", False):
            return _fail("The SSH command box is turned off. Turn it on in the Tools page first.")
        try:
            rc, out, err = STATE["ssh"].exec(cmd)
            _log("ssh> %s" % logger.redact(cmd))
            return {"ok": True, "rc": rc, "stdout": out, "stderr": err}
        except Exception as e:
            return _fail(e)

    def get_dashboard(self):
        if not STATE["connected"]:
            return _fail("Not connected")
        try:
            stats = dashboard.get_stats(STATE["ssh"])
            return {"ok": True, "stats": stats, "leases": tools.dhcp_leases(STATE["ssh"])}
        except Exception as e:
            return _fail(e)

    def get_logs(self):
        with _lock:
            return list(STATE["logs"])

    def clear_logs(self):
        with _lock:
            STATE["logs"] = []
        return True
