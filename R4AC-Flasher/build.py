"""PyInstaller build script."""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
ENTRY = os.path.join(ROOT, "main.py")
NAME = "R4AC-Flasher"

cmd = [
    sys.executable, "-m", "PyInstaller",
    "--noconfirm",
    "--onefile",
    "--windowed",
    "--name", NAME,
    "--add-data", "ui;ui",
    "--hidden-import", "webview",
    "--hidden-import", "paramiko",
    ENTRY,
]
print("Running:", " ".join(cmd))
subprocess.run(cmd, check=True, cwd=ROOT)
print("Build complete. Output in dist/")
