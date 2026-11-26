#!/usr/bin/env python3
# 用 Authorization: Bearer 打 LocalAPI：先扫路由表面，再跑完整 CRUD + 开关环境
import json, os, re, time, urllib.error, urllib.parse, urllib.request

LA = "http://127.0.0.1:50325"
MM = "/Users/dearglory/Library/Application Support/adspower_global/cwd_global/lib/main.min.js"
TOKF = os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")
TOK = json.load(open(TOKF))["token"]


def ev(js, timeout=25):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=timeout).read().decode()).get("result")


txt = ev("String((document.body.innerText||'').slice(0,4000))") or ""
m = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{24,})", txt)
KEY = m.group(1)
print("API Key:", KEY[:10] + "..." + KEY[-6:])


def call(method, path, body=None, timeout=20, quiet=False):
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
    dt = round(time.time() - t0, 1)
    try:
        p = json.loads(raw)
    except Exception:
        p = {"raw": raw[:120]}
    if not quiet:
        print("  %-4s %-54s %4ss %s" % (method, path[:54], dt, json.dumps(p, ensure_ascii=False)[:170]))
    return p


s = open(MM, encoding="utf-8", errors="replace").read()
pub = sorted(set(p for p in re.findall(r"[/]api/v[12][/][A-Za-z0-9_\-/{}.]+", s)))
print("\n========== 路由表面扫描（/api/v1、/api/v2 共 %d 条，GET） ==========" % len(pub))
ok_routes, notfound = [], []
for p in pub:
    q = call("GET", p, quiet=True, timeout=12)
    msg = q.get("msg") if isinstance(q, dict) else None
    code = q.get("code") if isinstance(q, dict) else None
    raw = q.get("raw") if isinstance(q, dict) else None
    if raw == "Not Found" or (msg or "").startswith("Not Found"):
        q2 = call("POST", p, body={}, quiet=True, timeout=12)
        msg2 = q2.get("msg") if isinstance(q2, dict) else None
        raw2 = q2.get("raw") if isinstance(q2, dict) else None
        if raw2 == "Not Found":
            notfound.append(p)
        else:
            ok_routes.append((p, "POST", msg2, q2.get("code")))
    else:
        ok_routes.append((p, "GET", msg, code))
print("  存活路由 %d 条：" % len(ok_routes))
for p, meth, msg, code in ok_routes:
    print("    %-5s %-44s code=%-4s %s" % (meth, p, code, str(msg)[:56]))
print("  GET/POST 都 404（本版本未提供）:", len(notfound))

print("\n========== CRUD 与开关环境 ==========")
NEW = "api-mcp-test-20261120"
lst = call("GET", "/api/v1/user/list?page=1&limit=20")
items = (lst.get("data") or {}).get("list") if isinstance(lst.get("data"), dict) else None
print("  环境数:", len(items) if items else (lst.get("data") if not items else 0))

cr = call("POST", "/api/v2/browser-profile/create", {"profile_name": NEW, "remark": "LocalAPI 创建"}, timeout=60)
nid = (cr.get("data") or {}).get("user_id") if isinstance(cr.get("data"), dict) else None
print("  新建 user_id:", nid)

result = {"key_tail": KEY[-6:], "user_id": nid, "routes_alive": len(ok_routes)}
if nid:
    d1 = call("GET", "/api/v2/browser-profile/detail?user_id=%s" % nid)
    dd = d1.get("data") or {}
    fc = dd.get("fingerprint_config") or {}
    print("  详情: name=%s remark=%s ua=%s random_ua=%s" % (dd.get("profile_name"), dd.get("remark"),
                                                            str(fc.get("ua"))[:48], fc.get("random_ua")))
    call("POST", "/api/v2/browser-profile/update", {"user_id": nid, "profile_name": NEW + "-改", "remark": "改过备注"}, timeout=60)
    d2 = call("GET", "/api/v2/browser-profile/detail?user_id=%s" % nid)
    dd2 = d2.get("data") or {}
    result["rename_ok"] = (dd2.get("profile_name") == NEW + "-改")
    result["remark_ok"] = (dd2.get("remark") == "改过备注")
    print("  改名生效:", result["rename_ok"], "| 备注生效:", result["remark_ok"], "→", dd2.get("profile_name"))

    print("\n========== 启动该环境（走官方 start） ==========")
    st = call("GET", "/api/v2/browser-profile/start?user_id=%s" % nid, timeout=200)
    sd = st.get("data") or {}
    ws = sd.get("ws") or {}
    print("  pid:", sd.get("pid"), "| selenium:", ws.get("selenium"), "| puppeteer:", str(ws.get("puppeteer"))[:70])
    print("  debug_host:", sd.get("debug_host"), "debug_port:", sd.get("debug_port"), "| action:", sd.get("action"))
    result["start"] = {"pid": sd.get("pid"), "selenium": ws.get("selenium"),
                       "puppeteer": ws.get("puppeteer"), "debug_host": sd.get("debug_host"),
                       "debug_port": sd.get("debug_port")}
    json.dump(result, open("localapi-start.json", "w"), ensure_ascii=False, indent=1)
    print("  → 已写 localapi-start.json")

print("\n存活路由清单已存 localapi-routes.json")
json.dump({"alive": ok_routes, "not_found": notfound}, open("localapi-routes.json", "w"), ensure_ascii=False, indent=1)
