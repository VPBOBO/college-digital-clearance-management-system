#!/usr/bin/env bash
set -euo pipefail

API="${API_URL:-http://127.0.0.1:3000}"
WEB="${WEB_URL:-http://127.0.0.1:5173}"
PASS="${DEMO_PASS:-test123}"

python3 - "$API" "$WEB" "$PASS" << 'PY'
import http.cookiejar, json, subprocess, sys, urllib.error, urllib.request

API, WEB, PASS = sys.argv[1], sys.argv[2], sys.argv[3]

def client():
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

def req(op, method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"} if data else {}
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with op.open(r, timeout=5) as resp:
            raw = resp.read().decode()
            try:
                return resp.status, json.loads(raw) if raw else {}
            except Exception:
                return resp.status, raw
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="ignore")
    except Exception as e:
        return 0, str(e)

checks = [
    ("Student",    "juan.delacruz", "/api/student/clearance-requests"),
    ("Office",     "librarian",     "/api/staff/review-items?status=All"),
    ("Instructor", "inst-it301",    "/api/instructor/review-items?status=All"),
    ("Admin",      "admin",         "/api/admin/users"),
]

print(f"=== CDCMS Smoke Test ({API}) ===")
failed = False
conn_refused = False
for role, user, endpoint in checks:
    op = client()
    st, err = req(op, "POST", API + "/api/auth/login", {"username": user, "password": PASS})
    if st != 200:
        if st == 0:
            conn_refused = True
        print(f"  [FAIL] {role:<10} ({user}) login -> HTTP {st}")
        failed = True
        continue
    st_ep, data = req(op, "GET", API + endpoint)
    req(op, "POST", API + "/api/auth/logout", {})
    if st_ep != 200:
        print(f"  [FAIL] {role:<10} ({user}) GET {endpoint} -> HTTP {st_ep}")
        failed = True
        continue
    if role == "Student":
        reqs = data.get("requests", [])
        r0 = reqs[0] if reqs else {}
        items = []
        for v in r0.values():
            if isinstance(v, list) and v and isinstance(v[0], dict) and "status" in v[0]:
                items.extend(v)
        app = sum(1 for i in items if i.get("status") == "Approved")
        rej = sum(1 for i in items if i.get("status") == "Rejected")
        pen = sum(1 for i in items if i.get("status") == "Pending")
        detail = f"{len(reqs)} request(s) | Approved:{app} Rejected:{rej} Pending:{pen}"
    elif role == "Admin":
        detail = f"{len(data.get('users', []))} user account(s)"
    else:
        detail = f"{len(data.get('items', []))} review item(s)"
    print(f"  [PASS] {role:<10} ({user:<13}) -> {detail}")

st_web, _ = req(client(), "GET", WEB)
print(f"  [{'PASS' if st_web == 200 else 'INFO'}] Web UI     ({WEB}) -> {'reachable' if st_web == 200 else 'not running'}")

adb = subprocess.run(["adb", "devices"], capture_output=True, text=True)
if adb.returncode == 0:
    devs = [l.split()[0] for l in adb.stdout.splitlines()[1:] if "\tdevice" in l]
    print(f"  [INFO] Android    ADB devices -> {', '.join(devs) if devs else 'none connected'}")

if failed:
    if conn_refused:
        print("Hint: Backend is not running on :3000. Start it with ./scripts/dev-up.sh")
    sys.exit(1)
print("All API smoke checks passed.")
PY
