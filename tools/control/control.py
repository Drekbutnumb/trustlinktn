import argparse
import socket
import sys
import webbrowser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from panel.config import HOST, PORT


def already_running() -> bool:
    try:
        with socket.create_connection((HOST, PORT), timeout=0.5):
            return True
    except OSError:
        return False


def main() -> int:
    parser = argparse.ArgumentParser(description="TrustLinkTN control panel on http://127.0.0.1:9000")
    parser.add_argument("--open", action="store_true", help="open the panel in the browser")
    args = parser.parse_args()
    if already_running():
        if args.open:
            webbrowser.open(f"http://{HOST}:{PORT}/")
        print(f"The panel already runs on http://{HOST}:{PORT}")
        return 0
    from panel.server import serve

    print(f"TrustLinkTN panel: http://{HOST}:{PORT} (Ctrl+C to stop)")
    serve(open_browser=args.open)
    return 0


if __name__ == "__main__":
    sys.exit(main())
