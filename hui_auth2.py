#!/usr/bin/env python3
# 用 http.client 精确控制头名大小写，验 LocalAPI 50325 到底认哪个头；并读服务自己记的 runtime 值
import http.client
import json
import os
import re
import time
import urllib.parse
import urllib.request

S = os.path.expanduser("~/Library/Application Support/adspower_global/")
TOK = json.load(open(S + "premium-api.json"))["token"]
LOG = S + "cwd_global/log/log.2026-11-20.log"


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
print("页面 API Key len=%s 值=%s" % (len(KEY) if KEY else 0, KEY))

txt = open(LOG, errors="ignore").read()
puts = re.findall(r"runtime put key: (\w+), value: (\S{0,60})", txt)
seen = {}
for k, v in puts:
    seen[k] = v
print("服务 runtime 值:", {k: seen[k] for k in ("localAPISafeSwitch", "apiKey", "token") if k in seen})


def call(hdr_name, hdr_value):
    c = http.client.HTTPConnection("127.0.0.1", 50325, timeout=60)
    hdrs = {"content-type": "application/json"}
    if hdr_name:
        hdrs[hdr_name] = hdr_value
    c.request("POST", "/api/v2/browser-profile/list?page=1&limit=5", body=json.dumps({"page": 1, "limit": 5}), headers=hdrs)
    raw = c.getresponse().read().decode()
    c.close()
    time.sleep(1.6)
    try:
        j = json.loads(raw)
        n = len(((j.get("data") or {}).get("list")) or [])
        return "code=%s 条数=%s msg=%s" % (j.get("code"), n, j.get("msg"))
    except Exception:
        return "RAW " + raw[:90]


print("小写 api-key      ->", call("api-key", KEY))
print("混合 Api-Key      ->", call("Api-Key", KEY))
print("错误值 api-key    ->", call("api-key", "deadbeef" * 4))
print("login-token       ->", call("login-token", KEY))
print("不带              ->", call(None, None))
