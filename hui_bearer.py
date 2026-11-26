#!/usr/bin/env python3
# 正确姿势复测：Authorization: Bearer <页面 API Key>
import http.client
import json
import os
import re
import time
import urllib.parse
import urllib.request

S = os.path.expanduser("~/Library/Application Support/adspower_global/")
TOK = json.load(open(S + "premium-api.json")).get("token")


def ev(js):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=30).read().decode()).get("result")


ev("location.href='https://app-global.adspower.net/localApi'")
KEY = None
for _ in range(25):
    time.sleep(2)
    m = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{16,})", ev("String((document.body.innerText||'').slice(0,4000))") or "")
    if m:
        KEY = m.group(1)
        break
print("页面 API Key =", KEY)


def call(name, auth, path="/api/v2/browser-profile/list?page=1&limit=8", method="POST", body=None):
    c = http.client.HTTPConnection("127.0.0.1", 50325, timeout=60)
    hdrs = {"content-type": "application/json"}
    if auth:
        hdrs["authorization"] = auth
    c.request(method, path, body=json.dumps(body if body is not None else {"page": 1, "limit": 8}), headers=hdrs)
    raw = c.getresponse().read().decode()
    c.close()
    time.sleep(1.6)
    try:
        j = json.loads(raw)
        d = j.get("data") or {}
        return "%-22s code=%s 条数=%s total=%s msg=%s" % (name, j.get("code"), len(d.get("list") or []), d.get("total"), j.get("msg"))
    except Exception:
        return "%-22s RAW %s" % (name, raw[:80])


print(call("Bearer 页面Key", "Bearer " + (KEY or "")))
print(call("Bearer 错值", "Bearer " + "ab" * 24))
print(call("不带", None))
print(call("Bearer+查询", "Bearer " + (KEY or ""), "/api/v2/user-group/list", "GET", None))
