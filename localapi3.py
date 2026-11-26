#!/usr/bin/env python3
# 用正确参数跑 LocalAPI v2：列表 -> 新建 -> 改配置 -> 启动（限流友好，每步间隔）
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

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


def show(tag, p, extra=""):
    print("  %-22s code=%-4s %s %s" % (tag, p.get("code"), json.dumps(p, ensure_ascii=False)[:190], extra))
    return p


print("========== 1. 环境列表（v2） ==========")
lst = show("profile/list", call("POST", "/api/v2/browser-profile/list", {"page": 1, "limit": 20}))
dd = lst.get("data") or {}
items = dd.get("list") or []
print("  返回条数:", len(items), "| 总数:", dd.get("total"))
for it in items[:6]:
    print("    - profile_id=%s no=%s name=%s open=%s ip=%s" % (
        it.get("profile_id"), it.get("profile_no"), it.get("profile_name"), it.get("open_status"),
        (it.get("ip_country") or "")))

print("\n========== 2. 分组（被 3500 挡的那条） ==========")
show("user-group/list", call("GET", "/api/v2/user-group/list"))
show("v1 group/list", call("GET", "/api/v1/group/list"))

print("\n========== 3. 新建环境（group_id 必填） ==========")
gid = None
for k in ("group_id", "id"):
    v = (items[0].get(k) if items else None)
    if v:
        gid = v
        break
print("  从已有环境取到 group_id:", gid)
NEW = "api-mcp-test-20261120"
body = {"profile_name": NEW, "remark": "LocalAPI 建", "group_id": gid} if gid else {"profile_name": NEW, "remark": "LocalAPI 建", "group_id": "0"}
cr = show("create", call("POST", "/api/v2/browser-profile/create", body, timeout=90))
nid = (cr.get("data") or {}).get("profile_id") or (cr.get("data") or {}).get("user_id")
print("  新建 profile_id:", nid)

RESULT = {"list_total": dd.get("total"), "created": nid, "group_id_used": gid}

if nid:
    print("\n========== 4. 读详情 / 改配置 / 再读 ==========")
    d1 = show("detail", call("GET", "/api/v2/browser-profile/detail?profile_id=%s" % nid))
    if d1.get("code") != 0:
        d1 = show("active", call("GET", "/api/v2/browser-profile/active?profile_id=%s" % nid))
    p1 = d1.get("data") or {}
    fc = p1.get("fingerprint_config") or {}
    print("    name=%s remark=%s ua=%s" % (p1.get("profile_name"), p1.get("remark"), str(fc.get("ua"))[:52]))

    up = show("update", call("POST", "/api/v2/browser-profile/update",
                             {"profile_id": nid, "profile_name": NEW + "-改", "remark": "改过备注"}, timeout=90))
    d2 = show("detail-after", call("GET", "/api/v2/browser-profile/detail?profile_id=%s" % nid))
    p2 = d2.get("data") or {}
    RESULT["rename_ok"] = (p2.get("profile_name") == NEW + "-改")
    RESULT["remark_ok"] = (p2.get("remark") == "改过备注")
    print("    改名后 name=%s remark=%s | 改名生效=%s 备注生效=%s" % (
        p2.get("profile_name"), p2.get("remark"), RESULT["rename_ok"], RESULT["remark_ok"]))

    print("\n========== 5. 启动（POST start，保留给框架接管） ==========")
    st = show("start", call("POST", "/api/v2/browser-profile/start", {"profile_id": nid, "launch_type": 1}, timeout=240, gap=0))
    sd = st.get("data") or {}
    ws = sd.get("ws") or {}
    print("    pid=%s | selenium=%s | puppeteer=%s" % (sd.get("pid"), ws.get("selenium"), str(ws.get("puppeteer"))[:56]))
    print("    debug_host=%s debug_port=%s action=%s" % (sd.get("debug_host"), sd.get("debug_port"), sd.get("action")))
    RESULT["start"] = {"pid": sd.get("pid"), "selenium": ws.get("selenium"), "puppeteer": ws.get("puppeteer"),
                       "debug_host": sd.get("debug_host"), "debug_port": sd.get("debug_port"), "raw_keys": sorted(sd.keys())}

json.dump(RESULT, open(os.path.join(WS, "localapi-start.json"), "w"), ensure_ascii=False, indent=1)
print("\n已写 localapi-start.json")
print("提示：测试环境 %s (%s) 保持打开，供 Playwright/Puppeteer/Selenium 接管" % (NEW, nid))
