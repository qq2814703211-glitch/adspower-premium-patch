#!/usr/bin/env python3
# 看服务侧对安全开关的记录，以及 LocalAPI 页面此刻显示什么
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


for f in ["/tmp/adspower-premium.log", S + "cwd_global/log/log.2026-11-20.log"]:
    t = open(f, errors="ignore").read()
    print("\n=====", f, "len", len(t))
    for kw in ["runtime put", "localAPISafeSwitch", "local API", "local_api_safe_switch"]:
        print("  %-24s 命中 %s" % (kw, t.count(kw)))
        for m in list(re.finditer(re.escape(kw), t))[-2:]:
            print("      ..." + t[max(0, m.start() - 140):m.start() + 180].replace("\n", " ") + "...")

ev("location.href='https://app-global.adspower.net/localApi'")
time.sleep(6)
print("\n===== LocalAPI 页面文本 =====")
print((ev("String((document.body.innerText||'').slice(0,2500))") or "")[:900])
