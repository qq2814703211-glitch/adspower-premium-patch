#!/usr/bin/env python3
# 找本地服务自己暴露的管理端点（想把安全开关从外部按掉）
import re

p = "/Users/dearglory/Library/Application Support/adspower_global/cwd_global/lib/main.min.js"
s = open(p, errors="ignore").read()
routes = sorted(set(re.findall(r'"/(api|sys|fbcc|mix)/[A-Za-z0-9_\-/:.]+"', s)))
own = [r for r in routes if r.startswith("/api/")]
print("服务本地 /api/* 端点 %d 条:" % len(own))
print("  " + "  ".join(own))
for kw in ["putAll", "localAPISafeSwitch\\\"", "setCompanyConfig", "update-company-config", "set-company-config", "check-api-key"]:
    n = len(re.findall(kw, s))
    print("  %-26s 命中 %s" % (kw, n))
i = s.find("APIKeyWhiteList=[")
print("\nWhiteList:", s[i:i + 120])
for m in list(re.finditer(r"putAll\(", s))[:3]:
    print("  putAll ctx: ..." + s[max(0, m.start() - 260):m.start() + 200].replace("\n", " ") + "...")
