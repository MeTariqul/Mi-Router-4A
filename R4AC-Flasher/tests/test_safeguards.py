import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.router.detect import detect_variant
from app.router.flash import preflash_checks, is_forbidden_partition


def test_gigabit_rejected():
    v, reason = detect_variant("Xiaomi Mi Router 4A Gigabit", "1.0", None)
    assert v is None
    assert "Gigabit" in reason


def test_variant_unknown_requires_confirmation():
    v, reason = detect_variant("Xiaomi Mi Router 4A 100M", "1.0", None)
    assert v is None
    assert "confirmed" in reason.lower() or "variant" in reason.lower()


def test_forbidden_partitions():
    for p in ["Bootloader", "Factory", "u-boot", "radio", "art"]:
        assert is_forbidden_partition(p)
    assert not is_forbidden_partition("OS1")
    assert not is_forbidden_partition("firmware")


def test_preflash_checks_all_required():
    ok, errs = preflash_checks(False, False, False, "no", "FLASH")
    assert not ok
    assert len(errs) >= 3
    ok, errs = preflash_checks(True, True, True, "FLASH", "FLASH")
    assert ok
    assert errs == []


def test_preflash_wrong_confirmation():
    ok, errs = preflash_checks(True, True, True, "flash", "FLASH")
    assert not ok
    assert any("confirmation" in e.lower() for e in errs)
