#!/usr/bin/env python3
# 判定导出闪退是「我们 /ads/eval 等 Promise 的通道」还是「导出应答本身」
# 用法: hui_eval_crash.py fire        — 发出导出 fetch 但不等 Promise（页面自己收应答）
#       hui_eval_crash.py promise     — 发出导出 fetch 并等 Promise
#       hui_eval_crash.py promiselight — 等一个普通被接管接口的 Promise（对照组）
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
MODE = sys.argv[1]


def ev(js, t=90):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    try:
        return json.loads(urllib.request.urlopen(u, timeout=t).read().decode()).get("result")
    except Exception as e:
        return "EXC:" + type(e).__name__


def pid():
    o = subprocess.run("pgrep -f 'AdsPower Premium.app/Contents/MacOS'", shell=True, capture_output=True, text=True).stdout.split()
    return o[0] if o else None


FETCH = ("fetch('https://api-global.adspower.net/fbcc/user/export-user-list',{method:'POST',"
         "headers:{'content-type':'application/json'},body:JSON.stringify({fields:'id,number,name',ids:''})})")
if MODE == "fire":
    JS = "(function(){%s.then(function(r){window.__exp=r.status});return 'fired';})()" % FETCH
elif MODE == "promiselight":
    JS = "fetch('https://api-global.adspower.net/fbcc/user/get-user-count',{headers:{'content-type':'application/json'}}).then(function(r){return r.status})"
else:
    JS = "%s.then(function(r){return r.status})" % FETCH

print("模式:", MODE, "| 起始 pid =", pid())
before = set(x for x in os.listdir(DL) if x.startswith("user_list_"))
ev("location.href='https://app-global.adspower.net/browserList'")
time.sleep(10)
print("请求:", ev(JS))
alive = True
for i in range(14):
    time.sleep(5)
    p = pid()
    if p is None:
        print("t+%ds pid=None  <<< 主进程没了" % ((i + 1) * 5))
        alive = False
        break
print("存活:", alive, "| 新文件:", [x for x in os.listdir(DL) if x.startswith("user_list_") and x not in before][:2])
