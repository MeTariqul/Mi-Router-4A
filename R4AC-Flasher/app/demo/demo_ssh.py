"""Demo mode: simulate the router over SSH without hardware.

192.168.31.1 behaves like Xiaomi stock firmware, 192.168.1.1 like OpenWrt.
"""
import hashlib
import time

VARIANT = "xiaomi_mi-router-4a-100m-intl"


def _mtd(names):
    lines = ["dev:    size   erasesize  name"]
    lines += ['mtd%d: %08x 00010000 "%s"' % (i, size, name) for i, (name, size) in enumerate(names)]
    return "\n".join(lines) + "\n"


STOCK_MTD = _mtd([("u-boot", 0x20000), ("u-boot-env", 0x10000), ("Factory", 0x10000), ("crash", 0x10000),
                  ("cfg_bak", 0x10000), ("OS1", 0xc80000), ("overlay", 0x2a0000)])
OPENWRT_MTD = _mtd([("u-boot", 0x20000), ("u-boot-env", 0x10000), ("Factory", 0x10000),
                    ("firmware", 0xf80000), ("rootfs_data", 0xb90000), ("Bdata", 0x10000)])


class DemoSSH:
    def __init__(self):
        self.connected = False
        self.host = None
        self.files = {}

    def connect(self, host, user="root", password="", **kw):
        time.sleep(0.3)
        self.host = host
        self.connected = True
        return True

    def disconnect(self):
        self.connected = False

    def is_connected(self):
        return self.connected

    @property
    def stock(self):
        return self.host == "192.168.31.1"

    def _content(self, path):
        if path in self.files:
            return self.files[path]
        return ("demo partition " + path).encode() * 64

    def exec(self, cmd, timeout=60):
        cmd = cmd.strip()
        if cmd.startswith("md5sum "):
            path = cmd.split()[1]
            return 0, "%s  %s\n" % (hashlib.md5(self._content(path)).hexdigest(), path), ""
        if "openwrt_release" in cmd:
            if self.stock:
                return 1, "", ""
            return 0, ("DISTRIB_ID='OpenWrt'\nDISTRIB_RELEASE='24.10.5'\nDISTRIB_TARGET='ramips/mt76x8'\n"
                       "DISTRIB_ARCH='mipsel_24kc'\nDISTRIB_DESCRIPTION='OpenWrt 24.10.5'\n"), ""
        if cmd == "cat /proc/mtd":
            return 0, STOCK_MTD if self.stock else OPENWRT_MTD, ""
        if "board_name" in cmd:
            return 0, "" if self.stock else VARIANT.replace("_", ",", 1) + "\n", ""
        if "cat /proc/cpuinfo" in cmd and "grep" not in cmd:
            return 0, "system type\t: MediaTek MT7628AN ver:1 eco:2\nmachine\t\t: Xiaomi Mi Router 4A (100M Intl)\n", ""
        if "cpuinfo" in cmd and "processor" in cmd:
            return 0, "1\n", ""
        if "cpuinfo" in cmd:
            return 0, "system type : MediaTek MT7628AN ver:1 eco:2\nmachine : Xiaomi Mi Router 4A (100M Intl)\n", ""
        if "uname" in cmd:
            return 0, "Linux XiaoQiang 3.10.14 mips\n", ""
        if "sysinfo/model" in cmd or "device-tree/model" in cmd:
            return 0, "Xiaomi Mi Router 4A (100M Intl)\n", ""
        if cmd == "hostname":
            return 0, "OpenWrt\n", ""
        if "xiaoqiang_version" in cmd:
            return 0, "3.0.24\n" if self.stock else "", ""
        if "loadavg" in cmd:
            return 0, "0.12 0.08 0.05 1/61 1234\n", ""
        if cmd.startswith("uptime"):
            return 0, " 21:10:37 up 2 days,  3:14,  load average: 0.12, 0.08, 0.05\n", ""
        if cmd.startswith("free"):
            return 0, "60992 28416 18240\n", ""
        if cmd.startswith("df"):
            return 0, "/dev/mtdblock6           11840      1024     10816   9% /overlay\n", ""
        if "dhcp.leases" in cmd:
            return 0, ("1798300000 3c:28:6d:5a:10:01 192.168.1.101 Ayla-Pixel *\n"
                       "1798300000 f8:34:41:c2:77:03 192.168.1.103 thinkpad-x1 *\n"), ""
        if cmd.startswith("ping"):
            return 0, "PING 8.8.8.8: 56 data bytes\n64 bytes from 8.8.8.8: seq=0 ttl=117 time=12.3 ms\n", ""
        if cmd.startswith("traceroute"):
            return 0, " 1  203.0.113.1  2.1 ms\n 2  8.8.8.8  11.4 ms\n", ""
        if cmd.startswith("nslookup"):
            return 0, "Name: openwrt.org\nAddress: 198.51.100.80\n", ""
        if cmd.startswith("sysupgrade"):
            if " -b " in cmd:
                return 0, "", ""
            return 0, "Image check OK.\n", ""
        return 0, "Demo router: no output for this command.\n", ""

    def exec_rebooting(self, cmd, timeout=300):
        time.sleep(1.0)
        return -1, "", ""

    def exec_to_file(self, cmd, local_path, timeout=300):
        with open(local_path, "wb") as f:
            f.write(self._content(cmd.split()[-1]))
        time.sleep(0.1)

    def put_file(self, local_path, remote_path, progress=None):
        with open(local_path, "rb") as f:
            self.files[remote_path] = f.read()
        size = len(self.files[remote_path])
        for step in range(1, 6):
            time.sleep(0.15)
            if progress:
                progress(size * step // 5, size)
        return True

    def get_file(self, remote_path, local_path, progress=None):
        with open(local_path, "wb") as f:
            f.write(self._content(remote_path))
        return True
