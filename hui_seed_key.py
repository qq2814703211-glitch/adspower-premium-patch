#!/usr/bin/env python3
# 把当前界面显示的 API Key 落到本地档案库，保证改名前后的客户端配置不用换 Key
import io
import json
import os
import shutil

P = os.path.expanduser('~/Library/Application Support/adspower_global/premium-store.json')
# 密钥不入库：必须由环境变量 ADS_API_KEY_SEED 传入（原脚本里的硬编码值已移除）
KEY = os.environ.get('ADS_API_KEY_SEED', '')
d = json.load(io.open(P, encoding='utf-8'))
print('原有 api_key 字段:', ('<empty>' if not d.get('api_key') else '<set>'))
if not d.get('api_key'):
    if not KEY:
        raise SystemExit('未设置 ADS_API_KEY_SEED，且档案库里没有 api_key；拒绝写入空 Key')
    bak = P + '.bak-apikey'
    if not os.path.exists(bak):
        shutil.copy2(P, bak)
    d['api_key'] = KEY
    json.dump(d, io.open(P, 'w', encoding='utf-8'), ensure_ascii=False)
    print('已写入: <%d chars>' % len(KEY))
else:
    print('保留原有 api_key（未覆盖）')
