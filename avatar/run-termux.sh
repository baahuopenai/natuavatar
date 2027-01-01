#!/data/data/com.termux/files/usr/bin/bash
# NatuAvatar Studio — set up and run on an Android phone using Termux.
#
#   1. copy this repo (or its zip) to the phone, e.g. to ~/natuavatar
#   2. in Termux:  bash ~/natuavatar/avatar/run-termux.sh
#   3. it prints a public URL — that is the address to open in Chrome
#
# Nothing is sent anywhere except to the tunnel you start, which is what
# makes the page reachable from outside the phone.

set -uo pipefail

PORT=8123
HERE="$(cd "$(dirname "$0")" && pwd)"
AVATAR="$HERE"

say() { printf '\033[1;35m%s\033[0m\n' "$*"; }
die() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

[ -f "$AVATAR/index.html" ] || die "run this from the repo's avatar/ folder (no index.html next to it)"

say "==> packages"
pkg install -y python openssh curl >/dev/null 2>&1 || {
  pkg update -y >/dev/null 2>&1
  pkg install -y python openssh curl
}

say "==> serving the unified studio on port $PORT"
pkill -f "http.server $PORT" 2>/dev/null && { say "    stopped an old server on $PORT"; sleep 1; }
cd "$AVATAR" || die "cannot enter $AVATAR"
python -m http.server "$PORT" --bind 127.0.0.1 >"$AVATAR/server.log" 2>&1 &
SERVER_PID=$!
sleep 2
kill -0 "$SERVER_PID" 2>/dev/null || die "the server did not start (see $AVATAR/server.log)"

say "    local: http://127.0.0.1:$PORT/index.html"
if command -v termux-open-url >/dev/null 2>&1; then
  termux-open-url "http://127.0.0.1:$PORT/index.html" 2>/dev/null || true
fi

say "==> public tunnel (this is the address to open elsewhere)"
echo
echo "    Option A — cloudflared (recommended, real HTTPS, no account):"
echo "      \$PREFIX/bin/cloudflared tunnel --url http://localhost:$PORT"
echo
echo "    Option B — localhost.run (nothing to install):"
echo "      ssh -R 80:localhost:$PORT nokey@localhost.run"
echo

if [ -x "$PREFIX/bin/cloudflared" ] || command -v cloudflared >/dev/null 2>&1; then
  say "    starting cloudflared"
  cloudflared tunnel --url "http://localhost:$PORT"
else
  say "    starting localhost.run"
  ssh -R "80:localhost:$PORT" nokey@localhost.run
fi

kill "$SERVER_PID" 2>/dev/null || true
