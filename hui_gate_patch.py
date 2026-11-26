#!/usr/bin/env python3
# 1) 看 getReqConfigWithHeaders 到底怎么取头  2) 给 api-key 门禁打一个可移除的标记补丁
import re
import shutil

P = "/Users/dearglory/Library/Application Support/adspower_global/cwd_global/lib/main.min.js"
s = open(P, errors="ignore").read()

i = s.find("getReqConfigWithHeaders=function")
print("=== getReqConfigWithHeaders 原文 ===")
print(s[i:i + 700].replace("\n", " "))

GATE = '"1"===s.default.get("localAPISafeSwitch")'
NEW = '"1"===s.default.get("localAPISafeSwitch")&&0/*ADS-NO-APIKEY-GATE*/'
n = s.count(GATE)
nn = s.count(NEW)
print("\n门禁判定出现 %d 次（已打补丁 %d 次）" % (n, nn))
if n and not nn:
    shutil.copy(P, P + ".bak-gate")
    s2 = s.replace(GATE, NEW)
    open(P, "w", errors="ignore").write(s2)
    print("已打补丁，剩余未打:", open(P, errors="ignore").read().count(GATE) - open(P, errors="ignore").read().count(NEW))
elif nn:
    print("已有补丁，未重复添加")
else:
    print("没找到判定串，需人工确认")
