#!/usr/bin/env python3
# 最终一轮：等服务就绪 -> 把页面停在 /localApi（脚本要从页面文本取 API Key）-> 依次跑验收脚本
import json, os, subprocess, sys, time, urllib.parse, urllib.request

TOK = json.load(open(os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")))["token"]
NODE = os.path.expanduser("~/.hermes/tools/node-26.12.1-darwin-arm64/bin/node")


def ev(js):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=25).read().decode()).get("result")


for i in range(40):
    try:
        urllib.request.urlopen("http://127.0.0.1:50325/status", timeout=3).read()
        break
    except Exception:
        time.sleep(2)
print("local service up")

ev("location.href='https://app-global.adspower.net/localApi'")
time.sleep(4)

for label, cmd in [
    ("sweep", [sys.executable, "sweep_readonly.py"]),
    ("localapi3", [sys.executable, "localapi3.py"]),
    ("localapi3b", [sys.executable, "localapi3b.py"]),
    ("mcp", [NODE, "mcp_test3.cjs", "1003"]),
]:
    print("\n########## %s ##########" % label, flush=True)
    r = subprocess.run(cmd, cwd=os.path.dirname(os.path.abspath(__file__)), capture_output=True, text=True)
    print(r.stdout.strip()[-4000:])
    if r.returncode != 0:
        print("EXIT", r.returncode, r.stderr.strip()[-800:])
