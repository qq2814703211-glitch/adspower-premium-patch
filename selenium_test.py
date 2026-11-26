#!/usr/bin/env python3
# Selenium 通过 debuggerAddress 接管 AdsPower 已启动环境（用内核自带 chromedriver）
import glob, json, os, sys, time

info = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "localapi-start.json")))
st = info.get("start") or {}
host = st.get("debug_host") or "127.0.0.1"
port = str(st.get("debug_port") or "")
if not port:
    print("缺少调试端口:", st)
    sys.exit(1)

CD = glob.glob(os.path.expanduser(
    "~/Library/Application Support/adspower_global/cwd_global/chrome_*/chromedriver.app/Contents/MacOS/chromedriver"))
KERNEL = glob.glob(os.path.expanduser(
    "~/Library/Application Support/adspower_global/cwd_global/chrome_*/*.app/Contents/MacOS/AdsPower Browser"))
print("chromedriver:", CD[0] if CD else "(未找到)")
print("调试地址:", host + ":" + port)

from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.chrome.options import Options

opt = Options()
opt.debugger_address = host + ":" + port
if KERNEL:
    opt.binary_location = KERNEL[0]

svc = Service(executable_path=CD[0], log_output=os.devnull) if CD else Service(log_output=os.devnull)

out = {"debugger_address": host + ":" + port}
try:
    t0 = time.time()
    d = webdriver.Chrome(service=svc, options=opt)
    out["attached_in_sec"] = round(time.time() - t0, 1)
    d.set_page_load_timeout(60)
    existing = list(d.window_handles)
    d.get("https://example.com/")
    out["title"] = d.title
    out["url"] = d.current_url
    out["ua"] = d.execute_script("return navigator.userAgent;")
    out["webdriver_flag"] = d.execute_script("return navigator.webdriver;")
    d.execute_script("window.open('https://example.com/','_blank');")
    time.sleep(3)
    out["handles_after_open"] = len(d.window_handles)
    print("[Selenium] 附加耗时 %ss | 标题: %s" % (out["attached_in_sec"], out["title"]))
    print("[Selenium] URL:", out["url"])
    print("[Selenium] UA:", str(out["ua"])[:90])
    print("[Selenium] navigator.webdriver =", out["webdriver_flag"], "| 新开标签后窗口数:", out["handles_after_open"],
          "（原有", len(existing), "）")
    d.quit()
    out["quit_ok"] = True
except Exception as e:
    out["error"] = (type(e).__name__ + ": " + str(e))[:400]
    print("[Selenium] 失败:", out["error"])

json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "selenium-results.json"), "w"),
          ensure_ascii=False, indent=1)
print("结果已写 selenium-results.json")
