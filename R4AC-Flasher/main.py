"""Entry point for R4AC Flasher."""
import os
import sys

# ensure project root on path
ROOT = os.path.dirname(os.path.abspath(__file__))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from app import app as appmod, config, logger

import webview

UI_DIR = os.path.join(ROOT, "ui")
INDEX = os.path.join(UI_DIR, "index.html")


def main():
    api = appmod.Api()
    window = webview.create_window(
        "R4AC Flasher",
        INDEX,
        js_api=api,
        width=1180,
        height=760,
        resizable=True,
        min_size=(900, 600),
    )
    webview.start(debug=False)


if __name__ == "__main__":
    main()
