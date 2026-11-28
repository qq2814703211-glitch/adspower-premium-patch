#!/bin/bash
# AdsPower Premium 干净重启：先杀干净所有残留（含孤儿 helper），再启动
set -u
APP="/Applications/AdsPower Premium.app/Contents/MacOS/AdsPower Global"
WORK="$(cd "$(dirname "$0")" && pwd)"

count() { pgrep -f "AdsPower Premium.app" | wc -l | tr -d ' '; }

echo "before: $(count) procs; ports:"
lsof -nP -iTCP:20725 -sTCP:LISTEN 2>/dev/null | tail -1
lsof -nP -iTCP:50325 -sTCP:LISTEN 2>/dev/null | tail -1
lsof -nP -iTCP:20727 -sTCP:LISTEN 2>/dev/null | tail -1

# 1) 主进程先杀（让它可以正常清理子进程）
for p in $(pgrep -f "AdsPower Premium.app/Contents/MacOS/AdsPower Global"); do kill -TERM "$p" 2>/dev/null; done
sleep 2
# 2) 剩下的（孤儿 helper）逐个强杀
for p in $(pgrep -f "AdsPower Premium.app"); do kill -9 "$p" 2>/dev/null; done
sleep 2

for i in 1 2 3 4 5 6 7 8 9 10; do
  if [ "$(count)" = "0" ]; then break; fi
  sleep 1
  for p in $(pgrep -f "AdsPower Premium.app"); do kill -9 "$p" 2>/dev/null; done
done

echo "after kill: $(count) procs"
# 3) 端口必须真的释放，否则新实例的本地服务绑不上
for i in 1 2 3 4 5 6 7 8 9 10; do
  if ! lsof -nP -iTCP:20725 -sTCP:LISTEN >/dev/null 2>&1; then break; fi
  sleep 1
done
lsof -nP -iTCP:20725 -sTCP:LISTEN 2>/dev/null | tail -1 | sed 's/^/  still: /'

# 4) 启动
rm -f "$HOME/Library/Logs/adspower-premium/premium.log"
nohup "$APP" > "$WORK/run.log" 2>&1 &
echo "started pid $!"

# 5) 等服务就绪
TOKEN=$(python3 -c "import json,os;print(json.load(open(os.path.expanduser('~/Library/Application Support/adspower_global/premium-api.json')))['token'])" 2>/dev/null)
for i in $(seq 1 40); do
  sleep 2
  if curl -s -m 3 "http://127.0.0.1:20727/ads/ping?token=$TOKEN" | grep -q '"ok":true'; then
    echo "API ready after $((i*2))s"
    curl -s -m 3 "http://127.0.0.1:20725/api/getVersion" | head -c 120; echo
    exit 0
  fi
done
echo "TIMEOUT: API not ready"; tail -5 "$WORK/run.log"
exit 1