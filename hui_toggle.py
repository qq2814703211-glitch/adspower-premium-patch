#!/usr/bin/env python3
# 安全校验开关：读状态 -> 若为启用则点掉 -> 再读状态
import json
import os
import time
import urllib.parse
import urllib.request

S = os.path.expanduser("~/Library/Application Support/adspower_global/")
TOK = json.load(open(S + "premium-api.json")).get("token")
JS = ("(function(){var a=[];var sw=document.querySelectorAll('.el-switch');"
      "for(var i=0;i<sw.length;i++){var e=sw[i];var r=e.getBoundingClientRect();"
      "var box=e.closest('div');var lab=box&&box.parentElement?box.parentElement.innerText.replace(/\\n/g,'|').slice(0,24):'';"
      "a.push({i:i,cls:e.className.indexOf('is-checked')>-1?'ON':'OFF',x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),lab:lab});}"
      "return JSON.stringify(a);})()")


def get(path):
    return json.loads(urllib.request.urlopen("http://127.0.0.1:20727" + path + "&token=" + TOK, timeout=40).read().decode())


def ev(js):
    return get("/ads/eval?js=" + urllib.parse.quote(js))


def click(x, y):
    return get("/ads/click?x=%d&y=%d&button=left" % (x, y))


ev("location.href='https://app-global.adspower.net/localApi'")
time.sleep(6)
st = json.loads(ev(JS).get("result") or "[]")
print("开关节点:", json.dumps(st, ensure_ascii=False))
tgt = None
for s in st:
    if "安全校验" in (s.get("lab") or "") or len(st) == 1:
        tgt = s
        break
if tgt is None and st:
    tgt = st[0]
print("目标:", json.dumps(tgt, ensure_ascii=False))
if tgt and tgt["cls"] == "ON":
    print("点击:", click(tgt["x"], tgt["y"]))
    time.sleep(3)
    st2 = json.loads(ev(JS).get("result") or "[]")
    print("点完:", json.dumps(st2, ensure_ascii=False))
    txt = ev("String((document.body.innerText||'').slice(0,2500))") or ""
    i = txt.find("安全校验")
    print("页面该处: %r" % txt[max(0, i - 60):i + 90])
