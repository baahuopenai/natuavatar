#!/usr/bin/env bash
# Run every check in the unified repo: Python tests, JS↔Python parity,
# and syntax checks for all avatar modules.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

bold() { printf '\033[1m%s\033[0m\n' "$*"; }

bold "== 1. Python engine tests (upstream + unified) =="
python3 -m pytest natupy/tests -q

bold "== 2. Parity fixtures from the Python engine =="
python3 natupy/tools/reference_vectors.py

bold "== 3. JavaScript parity against Python =="
node avatar/tests/natupy-parity.test.mjs

bold "== 4. Syntax check every avatar module =="
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
fail=0
while IFS= read -r f; do
  cp "$f" "$tmp/check.mjs"
  if ! node --check "$tmp/check.mjs" 2>"$tmp/err"; then
    cat "$tmp/err"
    fail=1
  fi
done < <(find avatar/src avatar/tests -name '*.js' -o -name '*.mjs' | sort)
[ "$fail" = 0 ] || { echo "syntax check FAILED"; exit 1; }

bold "== 5. The web studio serves =="
python3 - <<'PY'
import http.server, threading, urllib.request, functools
threading.excepthook = lambda args: None  # urllib closes early; a broken pipe is not a failure
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def handle_error(self, *a): pass
handler = functools.partial(Quiet, directory="avatar")
class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address): pass  # early client close
srv = Server(("127.0.0.1", 0), handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
for path in ("/index.html", "/src/main.js", "/src/natupy/model.js",
             "/src/natupy/data/400_bra.json", "/baked/jump-400-bra.json"):
    with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=5) as r:
        assert r.status == 200, (path, r.status)
srv.shutdown()
print("all studio paths serve 200 OK")
PY

bold "all checks passed."
