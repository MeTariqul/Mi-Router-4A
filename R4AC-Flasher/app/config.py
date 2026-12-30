"""App configuration and constants."""
import json
import os

CONFIG_DIR = os.path.join(os.path.expanduser("~"), ".r4ac_flasher")
CONFIG_FILE = os.path.join(CONFIG_DIR, "config.json")
os.makedirs(CONFIG_DIR, exist_ok=True)

VERSION = "2.0.0"
STOCK_IP = "192.168.31.1"
OPENWRT_IP = "192.168.1.1"
SSH_USER = "root"
SSH_PORT = 22

TARGET = "ramips/mt76x8"
VARIANTS = {
    "xiaomi_mi-router-4a-100m": "China edition",
    "xiaomi_mi-router-4a-100m-intl": "International edition",
    "xiaomi_mi-router-4a-100m-intl-v2": "International edition, version 2",
}

# Forbidden partitions
FORBIDDEN_PARTITIONS = {"Bootloader", "Factory", "bootloader", "factory", "u-boot", "radio", "art"}

DEFAULTS = {
    "theme": "light",
    "demo_mode": False,
    # The SSH command box runs arbitrary commands as root: off until the user asks for it.
    "expert_shell": False,
    "backup_dir": os.path.join(CONFIG_DIR, "backups"),
    "firmware_dir": os.path.join(CONFIG_DIR, "firmware"),
    "ssh_timeout": 15,
    "command_timeout": 120,
}

_config = None


def image_name(release, variant):
    """Exact file name used on downloads.openwrt.org."""
    if variant not in VARIANTS:
        raise ValueError("Unknown variant: %s" % variant)
    return "openwrt-%s-ramips-mt76x8-%s-squashfs-sysupgrade.bin" % (release, variant)


def load():
    global _config
    if _config is not None:
        return _config
    if os.path.exists(CONFIG_FILE):
        try:
            with open(CONFIG_FILE, encoding="utf-8") as f:
                _config = {**DEFAULTS, **json.load(f)}
        except Exception:
            _config = dict(DEFAULTS)
    else:
        _config = dict(DEFAULTS)
    os.makedirs(_config["backup_dir"], exist_ok=True)
    os.makedirs(_config["firmware_dir"], exist_ok=True)
    return _config


def save(cfg=None):
    global _config
    if cfg is not None:
        _config = cfg
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(_config, f, indent=2)


def get(key, default=None):
    return load().get(key, default)


def set(key, value):
    c = load()
    c[key] = value
    save(c)
