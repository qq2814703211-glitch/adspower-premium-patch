#!/usr/bin/env python3
# localapi3.py 的契约修正版：8.9.23 的本地服务只认 name（没有 profile_name 参数），
# 且没有 /api/v2/browser-profile/detail 路由——改后用 list?profile_id 读回。
import json, os, re, time, urllib.error, urllib.parse, urllib.request

LA = "http://127.0.0.1:50325"
WS = "/Users/dearglory/Global-session/adspower-re-20261107"
TOK = json.load(open(os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")))["token"]


def ev(js, timeout=25):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=timeout).read().decode()).get("result")


txt = ev("String((document.body.innerText||'').slice(0,4000))") or ""
KEY = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{24,})", txt).group(1)


def call(method, path, body=None, timeout=60, gap=1.2):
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
        raw = json.dumps({"ERR": type(e).__name__ + ":" + str(e)[:140]})
    time.sleep(gap)
    try:
        return json.loads(raw)
    except Exception:
        return {"raw": raw[:150]}


def show(tag, p):
    print("  %-22s code=%-4s %s" % (tag, p.get("code"), json.dumps(p, ensure_ascii=False)[:190]))
    return p


def read_back(nid):
    r = call("POST", "/api/v2/browser-profile/list", {"profile_id": [nid]})
    return ((r.get("data") or {}).get("list") or [{}])[0]


NEW = "api-mcp-test-20261120b"
print("========== 1. 环境列表（v2） ==========")
lst = show("profile/list", call("POST", "/api/v2/browser-profile/list", {"page": 1, "limit": 20}))
dd = lst.get("data") or {}
items = dd.get("list") or []
print("  返回条数:", len(items), "| 总数:", dd.get("total"))
for it in items[:6]:
    print("    - profile_id=%s no=%s name=%s open=%s" % (it.get("profile_id"), it.get("profile_no"), it.get("profile_name"), it.get("open_status")))

print("\n========== 2. 分组 ==========")
show("user-group/list", call("GET", "/api/v2/user-group/list"))
show("v1 group/list", call("GET", "/api/v1/group/list"))

print("\n========== 3. 新建环境 ==========")
cr = show("create", call("POST", "/api/v2/browser-profile/create", {"name": NEW, "remark": "LocalAPI 建", "group_id": "0"}, timeout=90))
nid = (cr.get("data") or {}).get("profile_id")
print("  新建 profile_id:", nid)
row = read_back(nid)
print("  读回: name=%s remark=%s no=%s" % (row.get("profile_name"), row.get("remark"), row.get("profile_no")))

print("\n========== 4. 改名 / 改备注 / 再读 ==========")
show("update", call("POST", "/api/v2/browser-profile/update", {"profile_id": nid, "name": NEW + "-改", "remark": "改过备注"}))
row2 = read_back(nid)
print("  读回: name=%s remark=%s | 改名生效=%s 备注生效=%s" % (
    row2.get("profile_name"), row2.get("remark"),
    row2.get("profile_name") == NEW + "-改", row2.get("remark") == "改过备注"))

print("\n========== 5. 启动 ==========")
st = show("start", call("POST", "/api/v2/browser-profile/start", {"profile_id": nid}, timeout=240, gap=0))
sd = st.get("data") or {}
ws = sd.get("ws") or {}
print("  puppeteer=%s selenium=%s debug_port=%s" % (str(ws.get("puppeteer"))[:56], ws.get("selenium"), sd.get("debug_port")))

json.dump({"created": nid, "rename_ok": row2.get("profile_name") == NEW + "-改", "was_open": bool(ws.get("puppeteer"))},
          open(os.path.join(WS, "localapi-start2.json"), "w"), ensure_ascii=False, indent=1)
print("\n已写 localapi-start2.json")
