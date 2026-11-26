#!/usr/bin/env python3
# 用 Premium 自动化接口打开一个环境，把 CDP 调试地址写成框架脚本要读的文件
import json, os, re, sys, urllib.parse, urllib.request

TOK = json.load(open(os.path.expanduser("~/Library/Application Support/adspower_global/premium-api.json")))["token"]
API = "http://127.0.0.1:20727"
WS = os.path.dirname(os.path.abspath(__file__))


def get(path, timeout=200):
    u = API + path + ("&" if "?" in path else "?") + "token=" + TOK
    return json.loads(urllib.request.urlopen(u, timeout=timeout).read().decode())


lst = get("/ads/list")
items = lst.get("profiles") or lst.get("data")
if isinstance(items, dict):
    items = items.get("profiles") or items.get("list") or []
ids = []
for it in items or []:
    pid = it.get("id") or it.get("profile_id")
    if pid:
        ids.append((pid, it.get("name") or it.get("profile_name")))
print("环境:", ids)
if not ids:
    print("列表为空:", json.dumps(lst, ensure_ascii=False)[:200])
    sys.exit(1)

pid = sys.argv[1] if len(sys.argv) > 1 else ids[0][0]
print("打开:", pid, "（约 25s）")
op = get("/ads/open?id=" + pid)
print("open 返回:", json.dumps(op, ensure_ascii=False)[:240])
ws = op.get("ws") or ""
m = re.search(r"(?:://)?([\d.]+):(\d+)", str(ws))
if not m:
    print("没解析出调试地址:", ws)
    sys.exit(1)
host, port = m.group(1), m.group(2)
out = {"user_id": pid, "open_via": "Premium /ads/open",
       "start": {"pid": None, "selenium": host + ":" + port, "puppeteer": "http://" + host + ":" + port,
                 "debug_host": host, "debug_port": port, "ws": ws}}
json.dump(out, open(os.path.join(WS, "localapi-start.json"), "w"), ensure_ascii=False, indent=1)
print("CDP:", host + ":" + port, "| ws:", str(ws)[:90])
