#!/bin/bash
# AdsPower Premium 一键安装 / 重装
#
# 做法：复制一份 "AdsPower Global.app" 为 "AdsPower Premium.app"，
# 把 Resources/app.asar 解包成 Resources/app 目录（只加载目录，因为
# EnableEmbeddedAsarIntegrityValidation / OnlyLoadAppFromAsar 两个 fuse 都是关的），
# 再把自己的 boot 入口塞进去替换 package.json 的 main。
# 原版 app 完全不动，B 站式回滚 = 删掉 Premium.app。
set -euo pipefail

SRC="/Applications/AdsPower Global.app"
DST="/Applications/AdsPower Premium.app"
HERE="$(cd "$(dirname "$0")" && pwd)"

if [ ! -d "$SRC" ]; then
  echo "找不到 $SRC，先装 AdsPower Global" >&2
  exit 1
fi

if pgrep -f "AdsPower Premium.app" >/dev/null 2>&1; then
  echo "先退出 AdsPower Premium 再运行" >&2
  exit 1
fi
if pgrep -f "AdsPower Global.app/Contents/MacOS/AdsPower Global" >/dev/null 2>&1; then
  echo "先退出 AdsPower Global 再运行" >&2
  exit 1
fi

echo "==> 复制应用"
rm -rf "$DST"
cp -R "$SRC" "$DST"
xattr -cr "$DST" 2>/dev/null || true

RES="$DST/Contents/Resources"
TMP="$(mktemp -d /tmp/adspower-premium.XXXXXX)"
trap 'rm -rf "$TMP"' EXIT

echo "==> 解包 app.asar"
( cd "$RES" && npx --yes @electron/asar extract app.asar "$TMP/app" )

echo "==> 写入 hook 入口"
cp "$HERE/../app_full/dist/premium-backend.js" "$TMP/app/dist/premium-backend.js"
# 主进程顶层 require('./xlsx-lite.js')；官方 asar 内不含该文件，缺失会导致启动即抛错
cp "$HERE/../app_full/dist/xlsx-lite.js" "$TMP/app/dist/xlsx-lite.js"

echo "==> 写入离线前端镜像"
if [ -d "$HERE/spa" ]; then
  cp -R "$HERE/spa" "$TMP/app/spa"
  [ -f "$HERE/fixtures.json" ] && cp "$HERE/fixtures.json" "$TMP/app/fixtures.json"
else
  echo "   (没有 spa/，将联网加载官方前端)" >&2
fi

python3 - "$TMP/app/package.json" <<'PY'
import json, sys
p = sys.argv[1]
with open(p, encoding='utf-8') as f:
    d = json.load(f)
d['main'] = './dist/premium-backend.js'
with open(p, 'w', encoding='utf-8') as f:
    json.dump(d, f, ensure_ascii=False, indent=2)
PY

echo "==> 切换为目录加载"
mv "$RES/app.asar" "$RES/app.asar.original"
cp -R "$TMP/app" "$RES/app"

if [ -d "$TMP/app/spa" ] && [ "${ADS_OFFLINE:-0}" = "1" ]; then
  mkdir -p "$HOME/Library/Application Support/adspower_global"
  : > "$HOME/Library/Application Support/adspower_global/offline.flag"
  echo "==> 已启用离线模式"
fi

echo
echo "完成。启动：open \"/Applications/AdsPower Premium.app\""
echo "本地档案库：~/Library/Application Support/adspower_global/premium-store.json"
echo "自动化接口：~/Library/Application Support/adspower_global/premium-api.json"
echo "回滚：rm -rf \"/Applications/AdsPower Premium.app\""
