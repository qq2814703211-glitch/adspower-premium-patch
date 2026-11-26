#!/usr/bin/env python3
# localAPISafeSwitch 到底从哪取值
import re

p = "/Users/dearglory/Library/Application Support/adspower_global/cwd_global/lib/main.min.js"
s = open(p, errors="ignore").read()
for kw in ["local_api_safe_switch", "updateLocalAPISafeSwitch", "checkLocalAPISafeSwitchExpired"]:
    idxs = [m.start() for m in re.finditer(re.escape(kw), s)]
    print("\n===== %s 命中 %d 次" % (kw, len(idxs)))
    for i in idxs[:2]:
        print("  ..." + s[max(0, i - 500):i + 420].replace("\n", " ") + "...")

b = "/Users/dearglory/Global-session/adspower-re-20261107/app_full/dist/premium-backend.js"
t = open(b, errors="ignore").read()
i = t.find("get-val")
print("\n===== 替身对 get-val 的回答 =====")
while i > -1:
    print("  [%d] ...%s..." % (i, t[max(0, i - 200):i + 260].replace("\n", " ")))
    i = t.find("get-val", i + 1)
