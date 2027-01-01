#!/usr/bin/env bash
# Keep the two copies of the NatuPy coefficient data byte-identical:
# natupy/src/natupy/data (canonical) -> avatar/src/natupy/data (served copy).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ "${1:-}" = "--check" ]; then
  diff -rq natupy/src/natupy/data avatar/src/natupy/data \
    && echo "coefficient data in sync" || {
      echo "coefficient data OUT OF SYNC — run scripts/sync-data.sh"; exit 1; }
else
  mkdir -p avatar/src/natupy/data
  cp natupy/src/natupy/data/*.json avatar/src/natupy/data/
  echo "synced $(ls avatar/src/natupy/data | wc -l) coefficient files"
fi
