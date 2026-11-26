#!/usr/bin/env python3
# 探查 AdsPower 本地 API、MCP 入口，以及本机可用的自动化驱动栈
import json, os, shutil, subprocess, urllib.request, urllib.error

BASE = "http://127.0.0.1:20725"


def req(method, path, timeout=12, body=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if data:
        r.add_header("content-type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
            return resp.status, raw[:220].replace("\n", " ")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")[:200].replace("\n", " ")
    except Exception as e:
        return "ERR", (type(e).__name__ + ": " + str(e))[:200]


def sh(cmd, timeout=25):
    try:
        p = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=timeout)
        out = (p.stdout or p.stderr or "").strip().splitlines()
        return p.returncode, (out[0] if out else "")
    except Exception as e:
        return "ERR", type(e).__name__


print("========== 1. 本机驱动栈 ==========")
checks = [
    ("node", "node -v"),
    ("npm", "npm -v"),
    ("java", "java -version 2>&1"),
    ("python3", "python3 -V"),
    ("selenium(py)", "python3 -c 'import selenium;print(selenium.__version__)'"),
    ("webdriver-manager", "python3 -c 'import WDM;print(\"ok\")'"),
]
for name, cmd in checks:
    rc, out = sh(cmd)
    print("  %-18s %s | %s" % (name, rc, out[:90]))

WS = "/Users/dearglory/Global-session/adspower-re-20261107"
print("\n  工作区已装驱动包:")
for pkg in ["playwright", "puppeteer", "puppeteer-core", "selenium-webdriver", "chromedriver"]:
    p = os.path.join(WS, "node_modules", pkg)
    print("    %-18s %s" % (pkg, "有" if os.path.isdir(p) else "-"))

print("\n  chromedriver 可执行文件:")
for root in [
    "/Users/dearglory/Library/Application Support/adspower_global",
    "/Applications/AdsPower Premium.app/Contents/Resources/app",
]:
    rc, out = sh("find '%s' -name 'chromedriver*' -maxdepth 6 -type f 2>/dev/null | head -5" % root, 40)
    print("    %s\n      %s" % (root, out.replace("\n", "\n      ") or "(无)"))

print("\n========== 2. 内置 LocalAPI 接口面 ==========")
paths = [
    ("GET", "/api/getVersion"),
    ("GET", "/api/getApplicationUsage"),
    ("GET", "/api/browser/list"),
    ("GET", "/api/v1/browser/list?page=1&limit=5"),
    ("GET", "/api/v1/browser/profiles?page=1&limit=5"),
    ("GET", "/api/v1/group/list"),
    ("GET", "/api/v1/ip/check"),
    ("GET", "/api/v2/browser-profile/list?page=1&limit=5"),
    ("GET", "/api/getBrowserList"),
    ("GET", "/api/getCurrentBrowser"),
    ("GET", "/mcp"),
    ("GET", "/api/mcp"),
    ("GET", "/"),
]
for m, p in paths:
    st, body = req(m, p)
    print("  %-4s %-46s %-4s %s" % (m, p, st, body[:150]))

print("\n========== 3. 监听端口全景 ==========")
rc, out = sh("lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null | grep -iE 'AdsPower|20725|20727|20730|mcp' | head -12")
print(out or "  (无)")

print("\n========== 4. MCP 相关线索（代码里） ==========")
targets = {
    "premium-backend": "/Applications/AdsPower Premium.app/Contents/Resources/app/dist/premium-backend.js",
    "main.min": "/Users/dearglory/Library/Application Support/adspower_global/cwd_global/lib/main.min.js",
}
for name, f in targets.items():
    if not os.path.exists(f):
        print("  %-16s 文件缺失" % name)
        continue
    s = open(f, encoding="utf-8", errors="replace").read()
    hits = []
    low = s.lower()
    for kw in ["mcp", "modelcontextprotocol", "adspower-mcp", "stdio", "sse"]:
        i = low.find(kw)
        if i > -1:
            seg = s[max(0, i - 70):i + 90].replace("\n", " ")
            hits.append("%s@%d: %s" % (kw, i, seg))
    print("  %-16s %d 处" % (name, len(hits)))
    for h in hits[:5]:
        print("      " + h[:170])
