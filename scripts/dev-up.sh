#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
PIDS=()

cleanup() {
  for pid in "${PIDS[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
}
trap cleanup INT TERM EXIT

if ! ss -ltn '( sport = :3000 )' 2>/dev/null | grep -q ':3000'; then
  echo "Starting Backend on :3000..."
  (cd "$ROOT/backend" && npm run dev) &
  PIDS+=($!)
else
  echo "Backend already running on :3000."
fi

if ! ss -ltn '( sport = :5173 )' 2>/dev/null | grep -q ':5173'; then
  echo "Starting Web on :5173..."
  (cd "$ROOT/web" && npm run dev -- --host) &
  PIDS+=($!)
else
  echo "Web already running on :5173."
fi

if command -v adb >/dev/null 2>&1; then
  for dev in $(adb devices | awk 'NR>1 && $2=="device" {print $1}'); do
    adb -s "$dev" reverse tcp:3000 tcp:3000 >/dev/null && echo "ADB reverse enabled for $dev -> :3000"
  done
fi

echo ""
echo "=== CDCMS Local Stack ==="
echo "  Web (PC)      : http://127.0.0.1:5173"
echo "  API (Local)   : http://127.0.0.1:3000"
if [ -n "$LAN_IP" ]; then
  echo "  Phone (Wi-Fi) : $LAN_IP  (auto-normalizes to http://$LAN_IP:3000 in Android)"
fi
echo "  Demo logins   : juan.delacruz | librarian | inst-it301 | admin  (password: test123)"
echo "  Presets       : cd backend && npm run db:demo-state -- fresh | deficiency | almost-done"
echo ""

if [ "${#PIDS[@]}" -gt 0 ]; then
  wait
fi
