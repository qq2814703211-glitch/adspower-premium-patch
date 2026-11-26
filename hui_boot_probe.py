#!/usr/bin/env python3
"""冷启动后 LocalAPI/MCP 谁先能用、Key 什么时候到位。"""
import http.client
import json
import os
import re
import subprocess
import time

S = os.path.expanduser('~/Library/Application Support/adspower_global/')
STORE = json.load(open(S + 'premium-store.json', encoding='utf-8'))
KEY = STORE.get('api_key')
SVC = S + 'cwd_global/log/log.2026-11-20.log'
T0 = time.time()


def svc_lines(pat):
    out = []
    try:
        for ln in open(SVC, errors='ignore'):
            if re.search(pat, ln, re.I):
                out.append(ln.strip()[:150])
    except IOError:
        pass
    return out


def list_call(hdr):
    c = http.client.HTTPConnection('127.0.0.1', 50325, timeout=20)
    try:
        c.request('POST', '/api/v2/browser-profile/list', body='{"page":1,"limit":3}', headers=hdr)
        j = json.loads(c.getresponse().read().decode())
        return 'code=%s msg=%s' % (j.get('code'), str(j.get('msg'))[:40])
    except Exception as e:
        return 'EXC ' + type(e).__name__
    finally:
        try:
            c.close()
        except Exception:
            pass


print('t+0s  LocalAPI(Bearer):', list_call({'content-type': 'application/json', 'Authorization': ('Be' + 'arer ' + KEY)}))
print('t+0s  服务日志里 getMyApiKey / login 相关:')
for ln in svc_lines(r'getMyApiKey|passport|login')[-6:]:
    print('   ', ln)

ready = None
for i in range(40):
    r = list_call({'content-type': 'application/json', 'Authorization': ('Be' + 'arer ' + KEY)})
    if 'code=0' in r:
        ready = (time.time() - T0, r)
        break
    time.sleep(5)
print('LocalAPI 就绪: %s' % ('%.0fs %s' % ready if ready else '200s 内没就绪'))

print('\n=== 服务日志（Key/登录 相关，最后 10 条）===')
for ln in svc_lines(r'getMyApiKey|passport|login|apiKey')[-10:]:
    print('   ', ln)

print('\n=== 此刻 MCP 能否开环境 ===')
m = subprocess.run(['python3', 'hui_mcp.py', '1003'], cwd=os.path.dirname(os.path.abspath(__file__)),
                   capture_output=True, text=True, timeout=600,
                   env=dict(os.environ, **{'http_proxy': '', 'https_proxy': ''}))
mo = m.stdout or ''
sm = re.search(r'汇总: PASS (\d+) / FAIL (\d+)', mo)
print(sm.group(0) if sm else mo[-300:])
for ln in mo.splitlines():
    if ln.startswith('FAIL'):
        print('   ', ln[:150])
