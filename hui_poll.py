#!/usr/bin/env python3
# 启动后轮询：LocalAPI 何时开始接受 Bearer Key；同时盯主进程与服务进程是否还在
import http.client
import json
import os
import subprocess
import time

KEY = "***"
PATH = "/api/v2/browser-profile/list?page=1&limit=5"


def pids(pat):
    return subprocess.run("pgrep -f '" + pat + "'", shell=True, capture_output=True, text=True).stdout.split()


def call(auth):
    try:
        c = http.client.HTTPConnection("127.0.0.1", 50325, timeout=20)
        hdrs = {"content-type": "application/json"}
        if auth:
            hdrs["authorization"] = auth
        c.request("POST", PATH, body=json.dumps({"page": 1, "limit": 5}), headers=hdrs)
        raw = c.getresponse().read().decode()
        c.close()
    except Exception as e:
        return "CONN-" + type(e).__name__
    try:
        j = json.loads(raw)
        d = j.get("data") or {}
        return "code=%s n=%s msg=%s" % (j.get("code"), len(d.get("list") or []), j.get("msg"))
    except Exception:
        return "RAW " + raw[:60]


t0 = time.time()
first_ok = None
for i in range(18):
    mp = pids("AdsPower Premium.app/Contents/MacOS")
    sp = subprocess.run("lsof -nP -iTCP:50325 -sTCP:LISTEN -t", shell=True, capture_output=True, text=True).stdout.split()
    print("t+%3ds main=%-7s svc=%-7s Bearer: %s | 无鉴权: %s" % (
        time.time() - t0, (mp[0] if mp else "无"), (sp[0] if sp else "无"), call("Bearer " + KEY), call(None)), flush=True)
    if first_ok is None and "code=0" in call.__doc__ if False else False:
        pass
    time.sleep(10)
print("主进程:", pids("AdsPower Premium.app/Contents/MacOS"), " 浏览器进程数:", len(pids("user-data-dir")))
