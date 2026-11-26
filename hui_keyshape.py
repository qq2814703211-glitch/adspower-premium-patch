#!/usr/bin/env python3
# 取 get-my-api-key 的真实响应形状（想在本地固定这把 Key，让服务与界面立刻一致）
import json
import os
import time
import urllib.parse
import urllib.request

S = os.path.expanduser("~/Library/Application Support/adspower_global/")
TOK = json.load(open(S + "premium-api.json")).get("token")


def ev(js):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=60).read().decode()).get("result")


JS = ("fetch('https://api-global.adspower.net/sys/user/info/get-my-api-key?_local_api=adspower',"
      "{headers:{'content-type':'application/json'}}).then(function(r){return r.text()}).then(function(t){return String(t).slice(0,600)})")
print("原始响应:", ev(JS))
time.sleep(1)
JS2 = ("fetch('https://api-global.adspower.net/sys/user/info/get-my-api-key',"
       "{headers:{'content-type':'application/json'}}).then(function(r){return r.text()}).then(function(t){return String(t).slice(0,600)})")
print("不带参数:", ev(JS2))
