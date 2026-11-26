#!/usr/bin/env python3
# 挖 'Require api-key' 的判定条件与它读的字段，顺带看替身对拿 Key 那几个接口的作答
import io
import os
import re

P = os.path.expanduser('~/Library/Application Support/adspower_global/cwd_global/lib/main.min.js')
s = io.open(P, encoding='utf-8', errors='ignore').read()
print('文件大小:', len(s))
for m in re.finditer(r'Require api-key', s):
    i = m.start()
    print('\n----- @', i, '-----')
    print(s[max(0, i - 700):i + 120].replace('\n', ' '))
print('\n===== 与 apiKey 相关的接口名 =====')
for kw in ['get-my-api-key', 'my-api-key', 'api-key', 'apiKey', 'local_api_safe_switch', 'localAPISafeSwitch']:
    print('%-22s 出现 %d 次' % (kw, s.count(kw)))
print('\n===== apiKey 赋值点 =====')
for m in list(re.finditer(r'apiKey\s*[:=]', s))[:12]:
    i = m.start()
    print('...', s[max(0, i - 120):i + 150].replace('\n', ' '))
