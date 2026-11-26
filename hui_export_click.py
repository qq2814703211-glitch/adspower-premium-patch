#!/usr/bin/env python3
"""界面点「导出」：先勾选表头全选，再点按钮，看请求、文件、进程、界面提示。"""
import json
import os
import subprocess
import time
import urllib.parse
import urllib.request

S = os.path.expanduser("~/Library/Application Support/adspower_global/")
TOK = json.load(open(S + "premium-api.json")).get("token")
DL = os.path.expanduser("~/Downloads")


def ev(js, t=90):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    try:
        return json.loads(urllib.request.urlopen(u, timeout=t).read().decode()).get("result")
    except Exception as e:
        return "EXC:" + type(e).__name__


def pid():
    o = subprocess.run("pgrep -f 'AdsPower Premium.app/Contents/MacOS'", shell=True, capture_output=True, text=True).stdout.split()
    return o[0] if o else None


LOG = "/tmp/adspower-premium.log"
n0 = sum(1 for _ in open(LOG, errors="ignore")) if os.path.exists(LOG) else 0
before = set(x for x in os.listdir(DL) if x.startswith("user_list_"))
print("起始 pid =", pid())
print("导航:", ev("location.href='https://app-global.adspower.net/browserList'"))
time.sleep(10)
print("表头勾选:", ev("(function(){var c=document.querySelector('.el-table__header .el-checkbox,[class*=header] .el-checkbox');"
                     "if(!c)return 'no-header-checkbox';c.click();return 'checked';})()"))
time.sleep(2)
print("点导出:", ev("(function(){var b=[].slice.call(document.querySelectorAll('button,[role=button],span,div,a'));"
                   "var t=b.filter(function(e){return (e.innerText||'').trim()==='导出' && e.offsetParent!==null;});"
                   "if(!t.length)return 'no-btn';var e=t[t.length-1];e.click();return 'clicked:'+e.tagName;})()"))
time.sleep(8)
print("界面提示:", ev("(function(){var d=[].slice.call(document.querySelectorAll('.el-message,.el-message__content,"
                     ".el-dialog,.el-message-box,[role=alert]')).filter(function(e){return e.offsetParent!==null;});"
                     "return d.length?d.map(function(e){return String(e.innerText).slice(0,80)}).join(' || '):'无弹窗';})()"))
for i in range(10):
    time.sleep(5)
    p = pid()
    if p is None:
        print("t+%ds pid=None  <<< 主进程没了" % ((i + 1) * 5))
        break
print("存活:", pid() is not None, "| 新导出文件:", sorted(x for x in os.listdir(DL) if x.startswith("user_list_") and x not in before)[:2])
lines = open(LOG, errors="ignore").read().split("\n")[n0:]
hits = [x[:120] for x in lines if "export-user-list" in x or "export saved" in x or "CLOUD-STUB" in x and "export" in x]
print("这一步替身/导出日志:", hits[:4] if hits else "（无导出请求）")
