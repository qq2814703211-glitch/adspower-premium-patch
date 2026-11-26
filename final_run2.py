#!/usr/bin/env python3
# 重跑三项验收：每个脚本前都把页面停在 /localApi（脚本要从页面文本取 API Key）
import json, os, subprocess, sys, time, urllib.parse, urllib.request

TOK = json.load(open(os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")))["token"]
NODE = os.path.expanduser("~/.hermes/tools/node-26.12.1-darwin-arm64/bin/node")


def ev(js):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=25).read().decode()).get("result")


def goto_localapi():
    ev("location.href='https://app-global.adspower.net/localApi'")
    for i in range(10):
        time.sleep(2)
        t = ev("String((document.body.innerText||'').slice(0,4000))") or ""
        if "API Key" in t:
            return True
    return False


for label, cmd in [
    ("localapi3", [sys.executable, "localapi3.py"]),
    ("localapi3b", [sys.executable, "localapi3b.py"]),
    ("mcp", [NODE, "mcp_test3.cjs", "1003"]),
]:
    ok = goto_localapi()
    print("\n########## %s (page ready=%s) ##########" % (label, ok), flush=True)
    r = subprocess.run(cmd, cwd=os.path.dirname(os.path.abspath(__file__)), capture_output=True, text=True)
    print(r.stdout.strip()[-4200:])
    if r.returncode != 0:
        print("EXIT", r.returncode, r.stderr.strip()[-600:])
