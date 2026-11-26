#!/usr/bin/env python3
# 单独验导出：触发一次导出，然后盯主进程是否死掉（已观察到 2/2 次导出后约 1 分钟内静默退出）
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

S = os.path.expanduser("~/Library/Application Support/adspower_global/")
TOK = json.load(open(S + "premium-api.json")).get("token")
DL = os.path.expanduser("~/Downloads")
WHICH = sys.argv[1] if len(sys.argv) > 1 else "ui"


def ev(js, t=60):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=t).read().decode()).get("result")


def mainpid():
    o = subprocess.run("pgrep -f 'AdsPower Premium.app/Contents/MacOS'", shell=True, capture_output=True, text=True).stdout.split()
    return o[0] if o else None


def logtail(n=3):
    try:
        return open("/tmp/adspower-premium.log", errors="ignore").read().strip().split("\n")[-n:]
    except Exception:
        return []


p0 = mainpid()
before = set(x for x in os.listdir(DL) if x.startswith("user_list_"))
print("起始主进程 pid =", p0, flush=True)
if not p0:
    raise SystemExit("app 不在跑，先重启")

if WHICH == "ui":
    ev("location.href='https://app-global.adspower.net/browserList'")
    time.sleep(6)
    try:
        ev("fetch('https://api-global.adspower.net/fbcc/user/export-user-list',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fields:'id,number,name',ids:''})}).then(function(r){return r.status})")
    except Exception as e:
        print("      eval 回包异常:", type(e).__name__)
else:
    print("      只导航不导出（对照组）")

t0 = time.time()
last = p0
for i in range(24):
    time.sleep(5)
    p = mainpid()
    tag = "" if p == last else "  <<< 主进程变了"
    print("t+%3ds pid=%s%s" % (time.time() - t0, p, tag), flush=True)
    if p is None:
        print("      日志尾部:", logtail(3))
        break
    last = p
newf = [x for x in os.listdir(DL) if x.startswith("user_list_") and x not in before]
print("新导出文件:", newf[:2])
print("结束时主进程:", mainpid())
