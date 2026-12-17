#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install Node.js 22 LTS first, then re-run ./start-linux.sh."
  exit 1
fi

node "$ROOT/scripts/bootstrap.mjs"
exec "$ROOT/scripts/dev-up.sh"
