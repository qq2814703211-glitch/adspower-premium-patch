#!/usr/bin/env python3
# 给 api-key 比对打一个可移除补丁：runtime apiKey 还没被推下来（空）时不做比对
import shutil

P = "/Users/dearglory/Library/Application Support/adspower_global/cwd_global/lib/main.min.js"
OLD = 'if(n&&s.default.get("apiKey")!==n)'
NEW = 'if(n&&s.default.get("apiKey")&&s.default.get("apiKey")!==n)/*ADS-KEY-IF-PRESENT*/'
s = open(P, errors="ignore").read()
n = s.count(OLD)
m = s.count(NEW)
print("原式命中 %d，已打补丁 %d" % (n, m))
if m:
    print("已有补丁，跳过")
elif n:
    shutil.copy(P, P + ".bak-keygate")
    open(P, "w", errors="ignore").write(s.replace(OLD, NEW))
    t = open(P, errors="ignore").read()
    print("打补丁后：原式剩余 %d，补丁 %d" % (t.count(OLD), t.count(NEW)))
else:
    print("未找到原式，需人工核对（没有改动文件）")
