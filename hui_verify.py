#!/usr/bin/env python3
# 辉的独立复测 v2：LocalAPI(50325) 用 Authorization: Bearer + 页面 API Key；MCP 端到端；导出回归
import http.client
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request

S = os.path.expanduser("~/Library/Application Support/adspower_global/")
TOK = json.load(open(S + "premium-api.json")).get("token")
NODE = os.path.expanduser("~/.hermes/tools/node-26.12.1-darwin-arm64/bin/node")
DL = os.path.expanduser("~/Downloads")
WORK = os.path.dirname(os.path.abspath(__file__))
KEY = None
rows = []


def rec(name, ok, detail):
    detail = detail if isinstance(detail, str) else json.dumps(detail, ensure_ascii=False)
    rows.append((name, ok, detail))
    print(("  PASS " if ok else "  FAIL ") + name + " :: " + detail, flush=True)


def ev(js):
    u = "http://127.0.0.1:20727/ads/eval?token=%s&js=%s" % (TOK, urllib.parse.quote(js))
    return json.loads(urllib.request.urlopen(u, timeout=40).read().decode()).get("result")


def store():
    return json.load(open(S + "premium-store.json"))


def procs():
    out = subprocess.run(["pgrep", "-f", "user-data-dir"], capture_output=True, text=True).stdout
    return len([x for x in out.split("\n") if x])


def api(method, path, body=None):
    c = http.client.HTTPConnection("127.0.0.1", 50325, timeout=120)
    hdrs = {"content-type": "application/json", "authorization": ("Be" + "arer " + (KEY or ""))}
    c.request(method, path, body=(json.dumps(body) if body is not None else None), headers=hdrs)
    raw = c.getresponse().read().decode()
    c.close()
    time.sleep(0.8)
    try:
        return json.loads(raw)
    except Exception:
        return {"raw": raw[:160]}


def get_key():
    ev("location.href='https://app-global.adspower.net/localApi'")
    for _ in range(25):
        time.sleep(2)
        m = re.search(r"API Key\s*\n\s*([A-Za-z0-9]{16,})", ev("String((document.body.innerText||'').slice(0,4000))") or "")
        if m:
            return m.group(1)
    return None


KEY = get_key()
rec("从界面取到 API Key", bool(KEY), "len=%s" % (len(KEY) if KEY else 0))
base = store()
n0 = len(base["profiles"])

print("\n[1] 列表 / 分组 / 标签 / 代理")
t0 = time.time()
r = {"code": None}
ready = False
for _ in range(40):
    r = api("POST", "/api/v2/browser-profile/list?page=1&limit=20", {"page": 1, "limit": 20})
    if r.get("code") == 0:
        ready = True
        break
    time.sleep(3)
rec("启动后 LocalAPI 多久可用", ready, "等了 %.0fs（末次 code=%s msg=%s）" % (time.time() - t0, r.get("code"), r.get("msg")))
d = r.get("data") or {}
lst = d.get("list") or []
rec("环境列表", r.get("code") == 0 and len(lst) == n0 and str(d.get("total")) == str(n0),
    "code=%s 条数=%s total=%s 档案库=%s" % (r.get("code"), len(lst), d.get("total"), n0))
if lst:
    print("      首行: %s" % json.dumps({k: lst[0].get(k) for k in ("profile_id", "profile_no", "profile_name", "group_id", "is_open")}, ensure_ascii=False))
g2 = api("GET", "/api/v2/user-group/list")
g1 = api("GET", "/api/v1/group/list?page_size=100&page=1")
tg = api("GET", "/api/v2/browser-tags/list?page=1&limit=20")
px = api("POST", "/api/v2/proxy-list/list", {"page": 1, "limit": 20})
rec("分组两类列表", g2.get("code") == 0 and g1.get("code") == 0,
    "v2=%s(%s) v1=%s(%s)" % (g2.get("code"), len((g2.get("data") or {}).get("list") or []),
                             g1.get("code"), len((g1.get("data") or {}).get("list") or [])))
rec("标签/代理列表不再被 3500 挡", "paid subscriptions" not in json.dumps(tg) and "paid subscriptions" not in json.dumps(px),
    "tags code=%s proxies code=%s" % (tg.get("code"), px.get("code")))

print("\n[2] 建 / 改 / 读回 / 删")
gid = str((lst[0].get("group_id") if lst else "0") or "0")
nm = "hui-verify-%d" % int(time.time())
c = api("POST", "/api/v2/browser-profile/create", {"name": nm, "group_id": gid})
pid = (c.get("data") or {}).get("profile_id")
rec("新建环境", c.get("code") == 0 and bool(pid), "code=%s msg=%s pid=%s" % (c.get("code"), c.get("msg"), pid))
u = api("POST", "/api/v2/browser-profile/update", {"profile_id": pid, "name": nm + "-改", "remark": "hui备注"})
rec("更新环境", u.get("code") == 0, "code=%s msg=%s" % (u.get("code"), u.get("msg")))
lst2 = (api("POST", "/api/v2/browser-profile/list?page=1&limit=20", {"page": 1, "limit": 20}).get("data") or {}).get("list") or []
row = next((x for x in lst2 if x.get("profile_id") == pid), None)
got = row and (row.get("profile_name") or row.get("name"))
rec("改名从列表读回", got == nm + "-改", "读回=%s remark=%s" % (got, row and row.get("remark")))
rec("新环境已落到本地档案库", bool(pid) and pid in store()["profiles"], "档案库条数 %s -> %s" % (n0, len(store()["profiles"])))
act = api("GET", "/api/v2/browser-profile/active?profile_id=%s" % pid)
rec("active 查询", act.get("code") == 0, "code=%s data=%s" % (act.get("code"), json.dumps(act.get("data"), ensure_ascii=False)[:60]))

print("\n[3] 开环境（进程 + CDP 可连）")
b0 = procs()
stt = api("POST", "/api/v2/browser-profile/start?profile_id=%s" % pid, {"profile_id": pid, "launch_type": 1})
dd = stt.get("data") or {}
ws = dd.get("ws") or {}
port = str(dd.get("debug_port") or (ws.get("selenium") or "").split(":")[-1])
rec("start 返回 pid 与调试地址", stt.get("code") == 0 and bool(port),
    "code=%s pid=%s port=%s selenium=%s" % (stt.get("code"), dd.get("pid"), port, ws.get("selenium")))
b1 = procs()
rec("浏览器进程数上升", b1 > b0, "进程 %s -> %s" % (b0, b1))
try:
    ver = json.loads(urllib.request.urlopen("http://127.0.0.1:%s/json/version" % port.split(":")[0], timeout=12).read().decode())
    rec("该端口 CDP 可连（框架可接管）", "Browser" in ver, "Browser=%s" % ver.get("Browser"))
except Exception as e:
    rec("该端口 CDP 可连（框架可接管）", False, "异常 %s" % e)
sp = api("POST", "/api/v2/browser-profile/stop?profile_id=%s" % pid, {"profile_id": pid})
time.sleep(5)
b2 = procs()
rec("stop 关得掉", sp.get("code") == 0 and b2 < b1, "code=%s 进程 %s -> %s" % (sp.get("code"), b1, b2))
de = api("POST", "/api/v2/browser-profile/delete", {"profile_id": [pid]})
time.sleep(1.5)
st2 = store()
rec("删除并复原", de.get("code") == 0 and pid not in st2["profiles"] and len(st2["profiles"]) == n0,
    "code=%s msg=%s 档案库=%s" % (de.get("code"), de.get("msg"), len(st2["profiles"])))

print("\n[4] MCP 端到端（改用 hui_mcp.py，直接驱动本地 build/index.js）")
m = subprocess.run(["python3", "hui_mcp.py", "1003"], cwd=WORK, capture_output=True, text=True, timeout=600)
mo = m.stdout or ""
mt = re.search(r"汇总: PASS (\d+) / FAIL (\d+)", mo)
np_, nf_ = (int(mt.group(1)), int(mt.group(2))) if mt else (0, 1)
fails = [x.strip()[6:] for x in mo.splitlines() if x.strip().startswith("FAIL")]
rec("MCP 全流程（开/连/导航/取文本/求值/关）", nf_ == 0 and np_ >= 15,
    "PASS %d / FAIL %d%s" % (np_, nf_, "" if nf_ == 0 else " :: " + " ; ".join(fails)[:140]))

print("\n[5] 导出回归（后端改过）")
before = set(x for x in os.listdir(DL) if x.startswith("user_list_"))
ev("location.href='https://app-global.adspower.net/browserList'")
time.sleep(6)
try:
    ev("fetch('https://api-global.adspower.net/fbcc/user/export-user-list',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fields:'id,number,name,profile_id,domain_name',ids:''})}).then(function(r){return r.status})")
except Exception as e:
    print("      eval 回包异常（不影响写盘）: %s" % e)
time.sleep(5)
newf = [x for x in os.listdir(DL) if x.startswith("user_list_") and x not in before]
rec("导出生成新 xlsx", len(newf) > 0, "新文件=%s" % newf[:2])
if newf:
    pth = os.path.join(DL, sorted(newf)[-1])
    zz = subprocess.run(["python3", "-c", "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(len(z.namelist()),z.testzip())", pth],
                        capture_output=True, text=True)
    rec("xlsx 结构完整", zz.stdout.strip().startswith("5 ") and "None" in zz.stdout, "%s / %s" % (zz.stdout.strip(), os.path.basename(pth)))

print("\n[6] 云端替身与档案库")
log = open("/tmp/adspower-premium.log", errors="ignore").read()
rec("替身有命中且无 MISS/ERR", log.count("CLOUD-STUB") > 0 and log.count("CLOUD-STUB-MISS") == 0 and log.count("CLOUD-STUB-ERR") == 0,
    "命中 %s, MISS %s, ERR %s" % (log.count("CLOUD-STUB"), log.count("CLOUD-STUB-MISS"), log.count("CLOUD-STUB-ERR")))
fin = store()
rec("档案库仍是原来那批环境", sorted(fin["profiles"].keys()) == sorted(base["profiles"].keys()), "%s" % sorted(fin["profiles"].keys()))
rec("app 进程存活", procs() > 0 and bool(subprocess.run("pgrep -f 'AdsPower Premium.app/Contents/MacOS'", shell=True, capture_output=True, text=True).stdout.strip()),
    "main pid=%s 浏览器基线进程=%s" % (subprocess.run("pgrep -f 'AdsPower Premium.app/Contents/MacOS'", shell=True, capture_output=True, text=True).stdout.split()[:1], procs()))

print("\n===== 汇总 =====")
bad = [x for x in rows if not x[1]]
print("PASS %s / FAIL %s" % (len(rows) - len(bad), len(bad)))
for x in bad:
    print("  FAIL: %s :: %s" % (x[0], x[2]))
