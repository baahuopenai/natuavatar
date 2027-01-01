#!/usr/bin/env python3
"""Serve the NatuAvatar studio with no-store caching and a client-error beacon.

    python3 avatar/serve.py [port]        # default 8123, binds 0.0.0.0

no-store — the studio is a handful of small files that change often; a stale
module left in a browser cache mixes old and new code and fails in ways that
are invisible from the server. With no-store every reload runs exactly what
is on disk.

beacon — the boot watchdog in index.html reports client-side errors back as
GET /__err?m=<message>&at=<file>. Those lines are logged with a "!!" prefix,
so a boot error that only exists in the browser reaches this log verbatim.
"""
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8123


class Handler(SimpleHTTPRequestHandler):

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        line = fmt % args
        prefix = "!! " if "/__err?" in self.path else ""
        print(prefix + line, flush=True)

    def do_GET(self):
        if self.path.startswith("/__err?"):
            # one line, decoded, so the message is readable in the log
            from urllib.parse import unquote, parse_qs, urlsplit
            query = parse_qs(urlsplit(self.path).query)
            message = unquote(query.get("m", ["unknown"])[0])
            where = unquote(query.get("at", [""])[0])
            print(f"!! CLIENT ERROR: {message}" + (f"  [{where}]" if where else ""), flush=True)
            self.send_response(204)
            self.end_headers()
            return
        super().do_GET()


if __name__ == "__main__":
    print(f"serving {ROOT} on http://0.0.0.0:{PORT} (no-store, error beacon on)", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
