#!/usr/bin/env python3
# 用界面按钮导出（不经过 /ads/eval 的 Promise 通道），看主进程是否照样死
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


def mainpid():
    o = subprocess.run("pgrep -f 'AdsPower Premium.app/Contents/MacOS'", shell=True, capture_output=True, text=True).stdout.split()
    return o[0] if o else None


print("起始 pid =", mainpid())
before = set(x for x in os.listdir(DL) if x.startswith("user_list_"))
print("导航:", ev("location.href='https://app-global.adspower.net/browserList'"))
time.sleep(10)
loc = ("(function(){var b=[].slice.call(document.querySelectorAll('button,[role=button],span,a'));"
       "var t=b.filter(function(e){return (e.innerText||'').trim()==='导出'});"
       "return '候选='+t.length+'|'+(t.map(function(e){return e.tagName}).join(','));})()")
print("找到按钮:", ev(loc))
clk = ("(function(){var b=[].slice.call(document.querySelectorAll('button,[role=button],span,a'));"
       "var t=b.filter(function(e){return (e.innerText||'').trim()==='导出';});"
       "if(!t.length)return 'no-btn';t[0].click();return 'clicked';})()")
print("点击:", ev(clk))
for i in range(18):
    time.sleep(5)
    p = mainpid()
    print("t+%3ds pid=%s" % ((i + 1) * 5, p), flush=True)
    if p is None:
        break
newf = sorted(x for x in os.listdir(DL) if x.startswith("user_list_") and x not in before)
print("新导出文件:", newf[:3])
print("界面提示:", ev("(function(){var d=document.querySelector('.el-message,[class*=message],[role=alert]');"
                     "return d?String(d.innerText).slice(0,120):'no-dialog';})()"))
print("结束 pid =", mainpid())
