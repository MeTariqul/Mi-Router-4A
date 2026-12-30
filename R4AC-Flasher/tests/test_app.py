"""The flashing safeguards, exercised through the same API the interface uses (demo router)."""
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import pytest

from app import app as appmod, config
from app.demo.demo_ssh import DemoSSH, VARIANT
from app.router import backup, detect, flash


@pytest.fixture()
def api(tmp_path, monkeypatch):
    settings = dict(config.DEFAULTS, backup_dir=str(tmp_path / "b"), firmware_dir=str(tmp_path / "f"))
    os.makedirs(settings["firmware_dir"])
    monkeypatch.setattr(config, "_config", settings)
    monkeypatch.setattr(config, "save", lambda cfg=None: None)
    a = appmod.Api()
    a.set_demo(True)
    yield a
    a.set_demo(True)


def prepare(api, host):
    assert api.connect(host)["ok"]
    assert api.confirm_variant(VARIANT)["ok"]
    assert api.download_firmware()["ok"]
    assert api.backup_partitions()["ok"]


def test_real_image_name():
    assert config.image_name("25.12.7", VARIANT) == \
        "openwrt-25.12.7-ramips-mt76x8-xiaomi_mi-router-4a-100m-intl-squashfs-sysupgrade.bin"


def test_first_install_full_path(api):
    prepare(api, config.STOCK_IP)
    assert not api.first_install("flash")["ok"]
    assert api.first_install("FLASH")["ok"]
    assert not api.get_state()["connected"]


def test_upgrade_full_path(api):
    prepare(api, config.OPENWRT_IP)
    assert api.upgrade("UPGRADE")["ok"]


def test_upgrade_cannot_skip_checks(api):
    api.connect(config.OPENWRT_IP)
    result = api.upgrade("UPGRADE")
    assert not result["ok"] and "backup" in result["error"].lower() and "variant" in result["error"].lower()


def test_wrong_mode_refused(api):
    prepare(api, config.OPENWRT_IP)
    assert not api.first_install("FLASH")["ok"]


def test_reconnecting_clears_earlier_checks(api):
    prepare(api, config.STOCK_IP)
    api.connect(config.STOCK_IP)
    state = api.get_state()
    assert not (state["backup_verified"] or state["checksum_ok"] or state["variant_confirmed"])


def test_changing_demo_mode_drops_the_router(api):
    prepare(api, config.STOCK_IP)
    api.set_demo(False)
    state = api.get_state()
    assert not state["connected"] and not state["checksum_ok"]


def test_changed_firmware_file_refused(api):
    prepare(api, config.STOCK_IP)
    with open(appmod.STATE["last_firmware"], "ab") as f:
        f.write(b"x")
    assert not api.first_install("FLASH")["ok"]


def test_corrupted_upload_is_not_flashed(tmp_path):
    class Corrupting(DemoSSH):
        ran = False

        def put_file(self, local, remote, progress=None):
            self.files[remote] = b"damaged"

        def exec_rebooting(self, cmd, timeout=300):
            self.ran = True
            return 0, "", ""

    image = tmp_path / "fw.bin"
    image.write_bytes(b"good image")
    ssh = Corrupting()
    ssh.connect(config.STOCK_IP)
    with pytest.raises(RuntimeError, match="different"):
        flash.first_install_flash(ssh, str(image))
    assert not ssh.ran


def test_bad_partition_copy_fails_backup(tmp_path):
    class Lossy(DemoSSH):
        def exec_to_file(self, cmd, path, timeout=300):
            with open(path, "wb") as f:
                f.write(b"short")

    ssh = Lossy()
    ssh.connect(config.STOCK_IP)
    with pytest.raises(RuntimeError, match="does not match"):
        backup.backup_all_partitions(ssh, str(tmp_path))


@pytest.mark.parametrize("cpu", ["system type : MediaTek MT7621 ver:1", ""])
def test_wrong_or_unknown_processor_refused(cpu):
    class Other(DemoSSH):
        def exec(self, cmd, timeout=60):
            return (0, cpu, "") if cmd == "cat /proc/cpuinfo" else super().exec(cmd, timeout)

    ssh = Other()
    ssh.connect(config.STOCK_IP)
    assert not detect.identify(ssh, "stock")["supported"]


def test_tool_host_cannot_inject_commands(api):
    api.connect(config.OPENWRT_IP)
    for host in ["8.8.8.8; reboot", "$(reboot)", "-f", ""]:
        assert not api.run_tool("ping", host)["ok"]
