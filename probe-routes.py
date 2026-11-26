#!/usr/bin/env python3
# 从 app 自带代码里取 LocalAPI 权威路由表，然后逐个打到 20725 / 50325
import json, os, re, subprocess, urllib.request, urllib.error

MM = "/Users/dearglory/Library/Application Support/adspower_global/cwd_global/lib/main.min.js"
s = open(MM, encoding="utf-8", errors="replace").read()

print("========== LocalAPI 路由（代码里出现的 /api 路径） ==========")
paths = sorted(set(re.findall(r"[/]api[/][A-Za-z0-9_\-/{}.]+", s)))
for p in paths:
    print("  " + p)
print("  合计:", len(paths))

print("\n========== 其他可疑路由前缀 ==========")
for kw in ["mcp", "Mcp", "MCP"]:
    hits = sorted(set(re.findall(r'"[/][A-Za-z0-9_\-/]*' + kw + r'[A-Za-z0-9_\-/]*"', s)))
    if hits:
        print("  %-4s %s" % (kw, ", ".join(hits[:12])))

print("\n========== 谁在听 20725 / 50325 ==========")
for port in ("20725", "50325", "20727", "20730"):
    p = subprocess.run("lsof -nP -iTCP:%s -sTCP:LISTEN 2>/dev/null | tail -n +1 | head -3" % port,
                       shell=True, capture_output=True, text=True)
    lines = [l for l in p.stdout.splitlines() if l.strip()]
    print("  port %s: %s" % (port, (lines[1][:80] if len(lines) > 1 else "无监听")))


def req(port, path, timeout=10):
    url = "http://127.0.0.1:%s%s" % (port, path)
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", "replace")[:170].replace("\n", " ")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")[:120].replace("\n", " ")
    except Exception as e:
        return "ERR", (type(e).__name__ + ":" + str(e))[:120]


probes = ["/api/getVersion", "/api/getApplicationUsage", "/api/getUserAccountInfo",
          "/api/getBrowserList", "/api/browser/list", "/api/browser/open",
          "/api/browser/start", "/api/v1/browser/start", "/api/v1/browser/stop",
          "/api/v1/browser/list", "/api/v1/browser/profile", "/api/v1/group/list",
          "/api/getCountry", "/api/getProxy", "/api/mcp", "/mcp"]

for port in ("20725", "50325"):
    print("\n========== 打到 port %s ==========" % port)
    for pth in probes:
        st, body = req(port, pth)
        print("  %-32s %-4s %s" % (pth, st, body[:130]))
