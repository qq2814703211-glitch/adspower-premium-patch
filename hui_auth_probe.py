#!/usr/bin/env python3
# 定鉴权：POST /api/v2/browser-profile/list 分别用页面 API Key 与服务 AUTH 试
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request

S = os.path.expanduser("~/Library/Application Support/adspower_global/")
TOK = json.load(open(S + "premium-api.json"))["token"]


def ev(js):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=30).read().decode()).get("result")


ev("location.href='https://app-global.adspower.net/localApi'")
KEY = None
for _ in range(30):
    time.sleep(2)
    txt = ev("String((document.body.innerText||'').slice(0,4000))") or ""
    m = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{16,})", txt)
    if m:
        KEY = m.group(1)
        break
print("页面 API Key: len=%s 前8=%s" % (len(KEY) if KEY else 0, (KEY or "")[:8]))

pid = subprocess.run("lsof -nP -iTCP:50325 -sTCP:LISTEN -t", shell=True, capture_output=True, text=True).stdout.split()
AUTH = None
if pid:
    ew = subprocess.run("ps eww -p " + pid[0], shell=True, capture_output=True, text=True).stdout
    m = re.search(r"AUTH=(\S+)", ew)
    AUTH = m.group(1) if m else None
print("服务 AUTH(JWT): len=%s 前8=%s" % (len(AUTH) if AUTH else 0, (AUTH or "")[:8]))


def post(path, body, headers):
    hh = {"content-type": "application/json"}
    hh.update({k: v for k, v in headers.items() if v})
    req = urllib.request.Request("http://127.0.0.1:50325" + path, data=json.dumps(body).encode(),
                                 method="POST", headers=hh)
    try:
        raw = urllib.request.urlopen(req, timeout=60).read().decode()
    except urllib.error.HTTPError as e:
        raw = "HTTP" + str(e.code) + " " + e.read().decode()[:120]
    except Exception as e:
        raw = "EXC " + str(e)
    time.sleep(1.7)
    return raw


P = "/api/v2/browser-profile/list"
for name, h in [("无鉴权", {}),
                ("Bearer 页面Key", {"Authorization": "***" + (KEY or "")}),
                ("Bearer 服务AUTH", {"Authorization": "***" + (AUTH or "")}),
                ("api-key 页面Key", {"api-key": KEY}),
                ("api-key 服务AUTH", {"api-key": AUTH})]:
    raw = post(P, {"page": 1, "limit": 5}, h)
    n = 0
    tot = None
    try:
        j = json.loads(raw)
        n = len(((j.get("data") or {}).get("list")) or [])
        tot = (j.get("data") or {}).get("total")
    except Exception:
        pass
    print("%-16s -> 条数=%s total=%s | %s" % (name, n, tot, raw[:110].replace("\n", " ")))
