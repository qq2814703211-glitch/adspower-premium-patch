#!/usr/bin/env python3
# 用本 build 真正接受的参数名（name）验证改名/备注；顺带确认 create 的 name 生效
import json, os, re, time, urllib.error, urllib.parse, urllib.request

LA = "http://127.0.0.1:50325"
TOK = json.load(open(os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")))["token"]
STORE = os.path.expanduser("~/Library/Application Support/adspower_global/premium-store.json")


def ev(js):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=25).read().decode()).get("result")


txt = ev("String((document.body.innerText||'').slice(0,4000))") or ""
KEY = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{24,})", txt).group(1)


def call(method, path, body=None, timeout=120, gap=1.3):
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
    time.sleep(gap)
    try:
        return json.loads(raw)
    except Exception:
        return {"raw": raw[:200]}


cr = call("POST", "/api/v2/browser-profile/create", {"name": "name-param-ok", "group_id": "0", "remark": "建时备注"})
print("create:", json.dumps(cr, ensure_ascii=False)[:200])
nid = (cr.get("data") or {}).get("profile_id")
p = json.load(open(STORE))["profiles"].get(nid or "", {})
print("store after create: name=%r remark=%r" % (p.get("name"), p.get("login_user_comment")))

up = call("POST", "/api/v2/browser-profile/update", {"profile_id": nid, "name": "renamed-by-api", "remark": "改过备注"})
print("update:", json.dumps(up, ensure_ascii=False)[:200])
p = json.load(open(STORE))["profiles"].get(nid or "", {})
print("store after update: name=%r remark=%r" % (p.get("name"), p.get("login_user_comment")))

lst = call("POST", "/api/v2/browser-profile/list", {"profile_id": [nid]})
row = ((lst.get("data") or {}).get("list") or [{}])[0]
print("list row: id=%s name=%s remark=%s no=%s" % (row.get("profile_id"), row.get("profile_name"), row.get("remark"), row.get("profile_no")))

dl = call("POST", "/api/v2/browser-profile/delete", {"profile_id": [nid]})
print("delete:", json.dumps(dl, ensure_ascii=False)[:160])
print("store order:", json.load(open(STORE))["order"])
