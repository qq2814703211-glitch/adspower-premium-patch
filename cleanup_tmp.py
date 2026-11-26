#!/usr/bin/env python3
# 收尾：关掉测试环境、删除非基线环境，保证 premium-store.json 仍是最初那 4 个
import json, os, re, subprocess, time, urllib.error, urllib.parse, urllib.request

LA = "http://127.0.0.1:50325"
KEEP = ["k17obypp", "k1juyika", "k1irl6c0", "k1iot8s7"]
TOK = json.load(open(os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")))["token"]
STORE = os.path.expanduser("~/Library/Application Support/adspower_global/premium-store.json")


def ev(js):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=25).read().decode()).get("result")


txt = ev("String((document.body.innerText||'').slice(0,4000))") or ""
KEY = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{24,})", txt).group(1)


def call(method, path, body=None, timeout=120, gap=1.2):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(LA + path, data=data, method=method)
    r.add_header("Authorization", "Bearer " + KEY)
    if data:
        r.add_header("content-type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
    except Exception as e:
        raw = json.dumps({"ERR": str(e)[:120]})
    time.sleep(gap)
    try:
        return json.loads(raw)
    except Exception:
        return {"raw": raw[:150]}


lst = call("POST", "/api/v2/browser-profile/list", {"page": 1, "limit": 100})
rows = (lst.get("data") or {}).get("list") or []
extra = [r["profile_id"] for r in rows if r.get("profile_id") not in KEEP]
print("all:", [r.get("profile_id") for r in rows])
print("extra:", extra)

for pid in extra:
    print("stop", pid, json.dumps(call("POST", "/api/v2/browser-profile/stop", {"profile_id": pid}), ensure_ascii=False)[:120])
time.sleep(3)
for pid in extra:
    print("delete", pid, json.dumps(call("POST", "/api/v2/browser-profile/delete", {"profile_id": [pid]}), ensure_ascii=False)[:120])

time.sleep(3)
d = json.load(open(STORE))
print("store order:", d["order"])
print("store count:", len(d["profiles"]))
print("chrome procs:", subprocess.run(["bash", "-c", "pgrep -f user-data-dir | wc -l | tr -d ' '"], capture_output=True, text=True).stdout.strip())
