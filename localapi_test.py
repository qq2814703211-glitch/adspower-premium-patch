#!/usr/bin/env python3
# AdsPower LocalAPI (50325) 实测：读写环境配置 + 启动/关闭环境
import json, os, re, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

LA = "http://127.0.0.1:50325"
TOKF = os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")
TOK = json.load(open(TOKF))["token"]
LOG = []


def ev(js, timeout=25):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=timeout).read().decode()).get("result")


def call(method, path, key, body=None, timeout=90):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(LA + path, data=data, method=method)
    r.add_header("api-key", key)
    if data:
        r.add_header("content-type", "application/json")
    t0 = time.time()
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
    except Exception as e:
        raw = json.dumps({"ERR": type(e).__name__ + ":" + str(e)[:150]})
    dt = round(time.time() - t0, 1)
    try:
        parsed = json.loads(raw)
    except Exception:
        parsed = {"raw": raw[:200]}
    rec = {"method": method, "path": path, "sec": dt, "resp": parsed}
    LOG.append(rec)
    code = parsed.get("code") if isinstance(parsed, dict) else None
    print("  %-5s %-52s %4ss code=%s %s" % (method, path[:52], dt, code, json.dumps(parsed, ensure_ascii=False)[:150]))
    return parsed


print("========== 0. 取 API Key ==========")
txt = ev("String((document.body.innerText||'').slice(0,4000))") or ""
m = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{24,})", txt)
KEY = m.group(1) if m else None
print("  API Key:", (KEY[:12] + "..." + KEY[-6:]) if KEY else "页面没找到")
if not KEY:
    sys.exit(1)

print("\n========== 1. 查询类 ==========")
lst = call("GET", "/api/v2/browser-profile/list?page=1&limit=20", KEY)
items = (lst.get("data") or {}).get("list") if isinstance(lst.get("data"), dict) else None
print("  返回环境数:", len(items) if items else "无 list 字段")
uid = None
if items:
    uid = items[0].get("user_id") or items[0].get("id")
    for it in items[:5]:
        print("    -", it.get("user_id") or it.get("id"), "|", it.get("profile_name") or it.get("name"),
              "| 打开状态:", it.get("open_status"), "|", it.get("ip_country"))
call("GET", "/api/v1/browser/status?user_id=%s" % uid, KEY)
call("GET", "/api/v2/browser-profile/kernels", KEY)
call("GET", "/api/v2/user-group/list", KEY)

print("\n========== 2. 写：新建一个环境 ==========")
NEW = "api-mcp-test-20261120"
cr = call("POST", "/api/v2/browser-profile/create", KEY, {"profile_name": NEW, "remark": "由 LocalAPI 创建"})
nid = (cr.get("data") or {}).get("user_id") if isinstance(cr.get("data"), dict) else None
if not nid:
    cr2 = call("POST", "/api/v2/browser-profile/create", KEY, {"profile_name": NEW})
    nid = (cr2.get("data") or {}).get("user_id") if isinstance(cr2.get("data"), dict) else None
print("  新建 user_id:", nid)

if nid:
    print("\n========== 3. 读回详情 + 改配置 + 再读 ==========")
    d1 = call("GET", "/api/v2/browser-profile/detail?user_id=%s" % nid, KEY)
    dd = d1.get("data") or {}
    print("  详情里的 name:", dd.get("profile_name"), "| remark:", dd.get("remark"),
          "| ua:", str((dd.get("fingerprint_config") or {}).get("ua"))[:60])
    call("POST", "/api/v2/browser-profile/update", KEY, {"user_id": nid, "profile_name": NEW + "-改", "remark": "改过备注"})
    d2 = call("GET", "/api/v2/browser-profile/detail?user_id=%s" % nid, KEY)
    dd2 = d2.get("data") or {}
    print("  改名后:", dd2.get("profile_name"), "| remark:", dd2.get("remark"))
    print("  改名生效:", (dd2.get("profile_name") == NEW + "-改"), "| 备注生效:", (dd2.get("remark") == "改过备注"))

    print("\n========== 4. 用新建环境做启动/关闭 ==========")
    st = call("GET", "/api/v2/browser-profile/start?user_id=%s" % nid, KEY, timeout=180)
    sd = st.get("data") or {}
    ws = sd.get("ws") or {}
    print("  start 返回 pid:", sd.get("pid"), "| selenium:", ws.get("selenium"), "| puppeteer:", str(ws.get("puppeteer"))[:60])
    json.dump({"user_id": nid, "start_data": sd, "key": KEY, "list_sample": (items or [])[:1]},
              open("localapi-start.json", "w"), ensure_ascii=False, indent=1)
    print("  已存 localapi-start.json")
    call("GET", "/api/v2/browser-profile/stop?user_id=%s" % nid, KEY, timeout=120)

    print("\n========== 5. 删除测试环境 ==========")
    dl = call("GET", "/api/v2/browser-profile/delete?user_id=%s" % nid, KEY)
    chk = call("GET", "/api/v2/browser-profile/detail?user_id=%s" % nid, KEY)
    print("  删除后详情 code:", chk.get("code"), "msg:", chk.get("msg"))

json.dump(LOG, open("localapi-log.json", "w"), ensure_ascii=False, indent=1)
print("\n完整日志: localapi-log.json（%d 条请求）" % len(LOG))
