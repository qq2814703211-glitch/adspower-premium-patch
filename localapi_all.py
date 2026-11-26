#!/usr/bin/env python3
# LocalAPI 全链批量验收：列表 -> 分组 -> 新建 -> 改 -> 开 -> 关 -> 删
import json, os, re, subprocess, time, urllib.error, urllib.parse, urllib.request

LA = "http://127.0.0.1:50325"
TOK = json.load(open(os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")))["token"]
STORE = os.path.expanduser("~/Library/Application Support/adspower_global/premium-store.json")


def ev(js, timeout=25):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=timeout).read().decode()).get("result")


txt = ev("String((document.body.innerText||'').slice(0,4000))") or ""
KEY = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{24,})", txt).group(1)


def call(method, path, body=None, timeout=180, gap=1.4):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(LA + path, data=data, method=method)
    r.add_header("Authorization", "Bearer " + KEY)
    if data:
        r.add_header("content-type", "application/json")
    t0 = time.time()
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
    except Exception as e:
        raw = json.dumps({"ERR": type(e).__name__ + ":" + str(e)[:120]})
    dt = time.time() - t0
    time.sleep(gap)
    try:
        o = json.loads(raw)
    except Exception:
        o = {"raw": raw[:200]}
    return o, dt


def store_ids():
    d = json.load(open(STORE))
    return d["order"][:], d


def procs():
    return subprocess.run(["bash", "-c", "pgrep -f user-data-dir | wc -l | tr -d ' '"],
                          capture_output=True, text=True).stdout.strip()


def show(tag, o, dt):
    print("%-16s %5.1fs code=%-4s %s" % (tag, dt, o.get("code"), json.dumps(o, ensure_ascii=False)[:300]))
    return o


print("=== 1. v1 user/list ===")
v1, dt = call("GET", "/api/v1/user/list?page=1&limit=50")
show("v1 list", v1, dt)
d1 = v1.get("data") or {}
print("    total=%s rows=%s first=%s" % (d1.get("total"), len(d1.get("list") or []),
      json.dumps((d1.get("list") or [{}])[0], ensure_ascii=False)[:260]))

print("=== 2. v2 browser-profile/list ===")
v2, dt = call("POST", "/api/v2/browser-profile/list", {"page": 1, "limit": 20})
show("v2 list", v2, dt)
d2 = v2.get("data") or {}
rows = d2.get("list") or []
print("    total=%s rows=%s" % (d2.get("total"), len(rows)))
for it in rows[:5]:
    print("    - id=%s no=%s name=%s group=%s open=%s" % (it.get("profile_id"), it.get("profile_no"),
          it.get("profile_name"), it.get("group_id"), it.get("open_status")))

print("=== 3. group lists ===")
g1, dt = call("GET", "/api/v1/group/list")
show("v1 group", g1, dt)
g2, dt = call("GET", "/api/v2/user-group/list")
show("v2 group", g2, dt)

print("=== 4. create ===")
cr, dt = call("POST", "/api/v2/browser-profile/create", {"profile_name": "stub-e2e-tmp", "group_id": "0", "remark": "stub"})
show("create", cr, dt)
nid = ((cr.get("data") or {}).get("profile_id"))
print("    new profile_id:", nid, "| store:", store_ids()[0])

print("=== 5. update ===")
up, dt = call("POST", "/api/v2/browser-profile/update", {"profile_id": nid, "profile_name": "stub-e2e-renamed", "remark": "改过备注"})
show("update", up, dt)
ids, st = store_ids()
p = st["profiles"].get(nid or "", {})
print("    store name=%r remark=%r" % (p.get("name"), p.get("login_user_comment")))

print("=== 6. open ===")
before = procs()
op, dt = call("POST", "/api/v2/browser-profile/start", {"profile_id": nid}, timeout=240, gap=0)
show("start", op, dt)
sd = op.get("data") or {}
ws = (sd.get("ws") or {})
print("    pid=%s ws.puppeteer=%s debug_port=%s" % (sd.get("pid"), str(ws.get("puppeteer"))[:60], sd.get("debug_port")))
time.sleep(3)
print("    chrome procs %s -> %s" % (before, procs()))

print("=== 7. local-active ===")
ac, dt = call("GET", "/api/v1/browser/local-active")
show("local-active", ac, dt)

print("=== 8. close ===")
cl, dt = call("POST", "/api/v2/browser-profile/stop", {"profile_id": nid}, timeout=120, gap=2)
show("stop", cl, dt)
time.sleep(3)
print("    chrome procs now:", procs())

print("=== 9. delete ===")
dl, dt = call("POST", "/api/v2/browser-profile/delete", {"profile_id": [nid]})
show("delete", dl, dt)
ids2, _ = store_ids()
print("    store now:", ids2)
