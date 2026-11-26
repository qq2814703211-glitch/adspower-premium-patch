#!/usr/bin/env python3
# 只读路由扇扫：确认被 3500 挡住的其余 local-api 路由现在都有本地应答且 code=0
import json, os, re, time, urllib.error, urllib.parse, urllib.request

LA = "http://127.0.0.1:50325"
TOK = json.load(open(os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")))["token"]


def ev(js):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=25).read().decode()).get("result")


def grab_key():
    ev("location.href='https://app-global.adspower.net/localApi'")
    time.sleep(4)
    t = ev("String((document.body.innerText||'').slice(0,4000))") or ""
    k = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{24,})", t)
    ev("location.href='https://app-global.adspower.net/browserList'")
    time.sleep(3)
    return k.group(1) if k else ""


KEY = grab_key()
if not KEY:
    raise SystemExit("API key not found on page")


def call(method, path, body=None, timeout=60, gap=1.15):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(LA + path, data=data, method=method)
    r.add_header("Authorization", "Bearer " + KEY)
    if data:
        r.add_header("content-type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
    except Exception as e:
        raw = json.dumps({"ERR": type(e).__name__ + ":" + str(e)[:100]})
    time.sleep(gap)
    try:
        return json.loads(raw)
    except Exception:
        return {"raw": raw[:120]}


CASES = [
    ("GET", "/api/v1/application/list", None),
    ("GET", "/api/v2/category/list", None),
    ("POST", "/api/v2/browser-tags/list", {"page": 1, "limit": 20}),
    ("POST", "/api/v2/proxy-list/list", {"page": 1, "limit": 20}),
    ("POST", "/api/v2/proxy/dynamic-proxy-traffic", {}),
    ("POST", "/api/v2/browser-profile/recycle-bin/list", {"page": 1, "limit": 20}),
    ("GET", "/api/v1/fb/list", None),
    ("GET", "/api/v1/user/list?page=1&limit=2", None),
    ("POST", "/api/v2/browser-profile/ua", {"profile_id": ["k17obypp"]}),
    ("GET", "/api/v2/browser-profile/kernels", None),
    ("GET", "/api/v1/browser/local-active", None),
    ("POST", "/api/v2/browser-profile/stop-all", {}),
    ("GET", "/api/v1/browser/active?user_id=k17obypp", None),
]

ok = 0
for m, p, b in CASES:
    r = call(m, p, b)
    c = r.get("code")
    flag = "OK " if c == 0 else "BAD"
    if c == 0:
        ok += 1
    print("%s %-6s %-46s code=%-5s %s" % (flag, m, p, c, json.dumps(r, ensure_ascii=False)[:160]))
print("\n%d/%d code=0" % (ok, len(CASES)))
