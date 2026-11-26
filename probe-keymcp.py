#!/usr/bin/env python3
# 查 api-key 校验逻辑 + MCP 页面实际内容
import glob, json, os, re, subprocess, time, urllib.parse, urllib.request

MM = "/Users/dearglory/Library/Application Support/adspower_global/cwd_global/lib/main.min.js"
s = open(MM, encoding="utf-8", errors="replace").read()
T = json.load(open(os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")))
TOK = T["token"]


def ev(js, timeout=25):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=timeout).read().decode()).get("result")


print("========== 1. api-key 校验逻辑 ==========")
for kw in ["Require api-key", "check-api-key", "api_key", "apiKey", "application-key"]:
    for m in list(re.finditer(re.escape(kw), s))[:2]:
        i = m.start()
        print("  [%s] ...%s..." % (kw, s[max(0, i - 260):i + 240].replace("\n", " ")[:500]))
        print()

print("========== 2. MCP 在 SPA 里的样子 ==========")
hits = 0
for f in glob.glob("/Users/dearglory/Global-session/adspower-re-20261107/spa/static/js/*.js"):
    t = open(f, encoding="utf-8", errors="replace").read()
    for m in list(re.finditer(r"[Mm][Cc][Pp]", t))[:3]:
        i = m.start()
        seg = t[max(0, i - 120):i + 200].replace("\n", " ")
        if "mcp" in seg.lower():
            print("  %s | ...%s..." % (os.path.basename(f), seg[:280]))
            hits += 1
            if hits > 7:
                break
    if hits > 7:
        break

print("\n========== 3. 打开 API & MCP 页面 ==========")
print("  当前路由:", ev("location.pathname"))
ev("location.href='https://app-global.adspower.net/localApi'; 'go'")
time.sleep(12)
print("  跳转后:", ev("location.pathname"))
txt = ev("String((function(){var m=document.querySelector('.main-content')||document.body;"
         "return (m.innerText||'').replace(/\\n{2,}/g,'\\n').slice(0,1400);})())")
print("  页面文本:")
for line in (txt or "").splitlines():
    if line.strip():
        print("    " + line.strip()[:120])

vals = ev("JSON.stringify([].slice.call(document.querySelectorAll('input')).map(function(i){return {ph:i.placeholder,v:(i.value||'').slice(0,40),ro:i.readOnly};}).slice(0,12))")
print("\n  输入框:", (vals or "")[:900])

print("\n========== 4. MCP 相关进程 / npm 包 ==========")
p = subprocess.run("ps -Ao pid,command | grep -i mcp | grep -v grep | head -5", shell=True, capture_output=True, text=True)
print(p.stdout.strip() or "  (无 mcp 进程)")
p2 = subprocess.run("ls '/Applications/AdsPower Premium.app/Contents/Resources/app/node_modules' | grep -i mcp | head -8",
                    shell=True, capture_output=True, text=True)
print("  node_modules 里的 mcp 包:", p2.stdout.strip().replace("\n", ", ") or "(无)")
