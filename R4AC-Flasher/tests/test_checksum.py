import sys, os, hashlib, tempfile
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.router import firmware


def test_sha256_file():
    d = tempfile.mkdtemp()
    p = os.path.join(d, "f.bin")
    data = b"hello world"
    with open(p, "wb") as f:
        f.write(data)
    expected = hashlib.sha256(data).hexdigest()
    assert firmware.sha256_file(p) == expected


def test_verify_firmware_match():
    d = tempfile.mkdtemp()
    p = os.path.join(d, "f.bin")
    data = b"firmware bytes"
    with open(p, "wb") as f:
        f.write(data)
    h = hashlib.sha256(data).hexdigest()
    ok, actual, exp = firmware.verify_firmware(p, h)
    assert ok
    assert actual == h
    assert exp == h


def test_verify_firmware_mismatch():
    d = tempfile.mkdtemp()
    p = os.path.join(d, "f.bin")
    with open(p, "wb") as f:
        f.write(b"abc")
    ok, actual, exp = firmware.verify_firmware(p, "0"*64)
    assert not ok
