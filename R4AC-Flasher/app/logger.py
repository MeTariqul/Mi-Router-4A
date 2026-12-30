"""Central logging for R4AC Flasher."""
import logging
import os
import re
import sys
from datetime import datetime

LOG_DIR = os.path.join(os.path.expanduser("~"), ".r4ac_flasher", "logs")
os.makedirs(LOG_DIR, exist_ok=True)
LOG_FILE = os.path.join(LOG_DIR, "r4ac_flasher.log")

logger = logging.getLogger("r4ac")
logger.setLevel(logging.DEBUG)

_fmt = logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")

_fh = logging.FileHandler(LOG_FILE, encoding="utf-8")
_fh.setLevel(logging.DEBUG)
_fh.setFormatter(_fmt)
logger.addHandler(_fh)

_sh = logging.StreamHandler(sys.stdout)
_sh.setLevel(logging.INFO)
_sh.setFormatter(_fmt)
logger.addHandler(_sh)


# Anything that looks like `password=...`, `--token ...` or `secret: ...` is hidden in logs.
_SECRET = re.compile(r"(?i)(\b(?:password|passwd|pwd|secret|token|api[_-]?key|key)\b\s*(?:[=:]\s*|\s+))(\S+)")


def redact(text):
    """Replace anything that looks like a credential with (removed)."""
    return _SECRET.sub(r"\1(removed)", str(text))


def log_command(cmd, redact_passwords=True):
    """Log a command, hiding anything that looks like a password or key."""
    safe = redact(cmd) if redact_passwords else str(cmd)
    logger.info("CMD: %s", safe)


def tail(n=200):
    try:
        with open(LOG_FILE, encoding="utf-8") as f:
            lines = f.readlines()
        return "".join(lines[-n:])
    except Exception:
        return ""
