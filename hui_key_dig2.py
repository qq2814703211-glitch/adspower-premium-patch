#!/usr/bin/env python3
# 读 getReqConfigWithHeaders / 开关来源 / apiKey 从哪个接口来
import io
import os
import re

P = os.path.expanduser('~/Library/Application Support/adspower_global/cwd_global/lib/main.min.js')
s = io.open(P, encoding='utf-8', errors='ignore').read()


def show(kw, back=260, fwd=520, n=2):
    print('\n########## %s ##########' % kw)
    for k, m in enumerate(re.finditer(re.escape(kw), s)):
        if k >= n:
            break
        i = m.start()
        print('--- @', i)
        print(s[max(0, i - back):i + fwd].replace('\n', ' '))


show('getReqConfigWithHeaders=function', 60, 900, 1)
show('checkLocalAPISafeSwitchExpired=function', 40, 700, 1)
show('get-my-api-key', 500, 700, 2)
print('\n===== put("apiKey" 的位置 =====')
for m in list(re.finditer(r'put\("apiKey"', s))[:6]:
    i = m.start()
    print('...', s[max(0, i - 320):i + 120].replace('\n', ' '))
