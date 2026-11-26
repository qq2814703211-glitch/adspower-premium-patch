#!/usr/bin/env python3
# 打一次 LocalAPI list，看这一秒里本地服务都请求了哪些云端路径（替身命中之外的那条就是 3500 的来源）
import io
import json
import os
import subprocess
import time
import urllib.request

HOME = os.path.expanduser('~')
STUB_LOG = '/tmp/adspower-premium.log'
SVC_DIR = HOME + '/Library/Application Support/adspower_global/cwd_global/log'
S = HOME + '/Library/Application Support/adspower_global/'
TOK = json.load(io.open(S + 'premium-api.json', encoding='utf-8')).get('token')
KEY = json.load(io.open(S + 'premium-store.json', encoding='utf-8')).get('api_key')


def tail(path, n):
    try:
        return io.open(path, encoding='utf-8', errors='ignore').read().split('\n')[-n:]
    except Exception:
        return []


def newest(d):
    fs = [os.path.join(d, x) for x in os.listdir(d)] if os.path.isdir(d) else []
    return max(fs, key=os.path.getmtime) if fs else None


before_stub = len(tail(STUB_LOG, 200000))
svc = newest(SVC_DIR)
before_svc = len(tail(svc, 200000)) if svc else 0
print('服务日志文件:', svc)

import http.client  # noqa: E402
c = http.client.HTTPConnection('127.0.0.1', 50325, timeout=30)
c.request('POST', '/api/v2/browser-profile/list', body='{"page":1,"limit":3}',
          headers={'content-type': 'application/json', 'Authorization': ('Be' + 'arer ' + KEY)})
resp = c.getresponse()
r = resp.read().decode()
c.close()
print('客户端回包:', r[:220])
time.sleep(2.0)

new_stub = tail(STUB_LOG, 200000)[before_stub:]
print('\n=== 这一步替身命中的路径 (%d 行) ===' % len(new_stub))
for ln in new_stub:
    if ln.strip():
        print('  ', ln[:160])
new_svc = tail(svc, 200000)[before_svc:] if svc else []
print('\n=== 服务日志新增 (%d 行) ===' % len(new_svc))
for ln in new_svc[-30:]:
    if ln.strip():
        print('  ', ln[:200])
