import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.demo.demo_ssh import DemoSSH
from app.router import backup


def test_list_mtd_parses():
    ssh = DemoSSH()
    ssh.connect("192.168.1.1")
    parts = backup.list_mtd(ssh)
    assert len(parts) >= 5
    names = [p["name"] for p in parts]
    assert "u-boot" in names
    assert "Factory" in names


def test_validate_mtd_layout():
    ssh = DemoSSH()
    ssh.connect("192.168.1.1")
    parts = backup.list_mtd(ssh)
    ok, msg = backup.validate_mtd_layout(parts)
    assert ok, msg


def test_backup_all_partitions():
    import tempfile
    ssh = DemoSSH()
    ssh.connect("192.168.1.1")
    d = tempfile.mkdtemp()
    res = backup.backup_all_partitions(ssh, d)
    assert len(res) >= 5
    assert os.path.exists(os.path.join(d, "checksums.sha256"))
    ok, msgs = backup.verify_backup_checksums(d)
    assert ok, msgs
