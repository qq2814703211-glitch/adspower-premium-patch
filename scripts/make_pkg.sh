#!/bin/bash
# 重出交付包：把当前已改好的 app + shim + 档案库备份装进 pkg，并打 zip。
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PKG="$ROOT/pkg/AdsPower-Premium-8.9.23"
APP="/Applications/AdsPower Premium.app"
DATA="$HOME/Library/Application Support/adspower_global"
VER=$(defaults read "$APP/Contents/Info" CFBundleShortVersionString 2>/dev/null || echo 8.9.23)

echo "== 打包 $APP (v$VER) 到 $PKG"
rm -rf "$PKG/AdsPower Premium.app"
ditto "$APP" "$PKG/AdsPower Premium.app"

mkdir -p "$PKG/shim" "$PKG/scripts"
ditto "$ROOT/shim_prepend.js" "$PKG/shim/shim_prepend.js"
ditto "$ROOT/scripts/fit_shim.py" "$PKG/scripts/fit_shim.py"
ditto "$DATA/premium-store.json" "$PKG/data/premium-store.json"
ditto "$ROOT/app_full/dist/premium-backend.js" "$PKG/appfiles/premium-backend.js" 2>/dev/null || { mkdir -p "$PKG/appfiles"; ditto "$ROOT/app_full/dist/premium-backend.js" "$PKG/appfiles/premium-backend.js"; }
ditto "$ROOT/app_full/dist/xlsx-lite.js" "$PKG/appfiles/xlsx-lite.js"
ditto "$ROOT/app_full/dist/premium-boot.js" "$PKG/appfiles/premium-boot.js"

cd "$ROOT/pkg" || exit 1
rm -f AdsPower-Premium-*.zip
ditto -c -k --sequesterRsrc --keepParent "AdsPower-Premium-$VER" "AdsPower-Premium-$VER-$(date +%Y%m%d).zip" || exit 1
Z=$(ls -t AdsPower-Premium-*.zip | head -1)
echo "== 产出: $PKG/../$Z"
ls -lh "$Z"
shasum -a 256 "$Z"
