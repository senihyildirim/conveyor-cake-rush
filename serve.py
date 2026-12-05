"""Local preview server for Conveyor Cake Rush.

Usage: python serve.py [port]   (default 8774), then open http://localhost:8774

The game is plain static files, but ES modules do not load from file://, so a
local server is needed. This one also disables caching so edits show on reload.
"""

import functools
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8774
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        print(f"Conveyor Cake Rush running at http://localhost:{port}")
        server.serve_forever()
