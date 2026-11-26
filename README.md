# adspower-premium-patch

AdsPower Premium 8.9.23（macOS）客户端补丁工程的源码与工具备份。
**私有仓库，仅用于灾难恢复，不发布、不分发、不对外提供。**

## 这是什么

对 `/Applications/AdsPower Premium.app` 的本地补丁，作用是让客户端在离线/无云端授权的情况下
正常跑本地环境管理，并把两处代理相关缺陷修好：

1. **新建环境无法添加代理**（`t_de956803`）——前端提交的是 form-urlencoded 的
   `proxytype` + `proxy=host:port`，补丁在 `parseBody` / `proxyFromRequest` 里补齐解析，
   落库到 `premium-store.json`。
2. **列表不显示代理信息**（`t_ee4a5a03`）——Chromium 代理栈不支持 SOCKS5 用户名/密码
   （只宣告 `0x00` 无认证，被服务端 `0xFF` 拒绝），因此 `session.setProxy` 必然失败。
   补丁改为在主进程手写 RFC 1928/1929 握手（`socks5Probe`），并把探测结果写回档案例的
   `ip` / `ip_country` 供列表展示；失败时兜底写代理端点 `host:port`，绝不伪造 IP。

`app_full/dist/premium-backend.js` 里的关键函数：
`parseBody`、`proxyFromRequest`、`normProxyConfig`、`socks5Probe`、`sweepProxyIps`、
`refreshProxyIps`、`checkProxyEgress`。

## 目录

```
app_full/dist/premium-backend.js   主补丁（CDP Fetch 拦截 + 本地 cloud stub + 代理探测）
app_full/dist/premium-boot.js      早期 boot shim
app_full/dist/premium-local.js     local profile backend shim（localStorage 档案子系统）
app_full/dist/main.js              官方 main 入口（对照用）
app_full/dist/xlsx-lite.js         xlsx 轻量替代
app_full/dist/static/js|html|style 官方静态资源（小体积，纳入以便对照/回滚）
patch/                             adspower-premium.cjs（asar 级 patch）、usage-hook.js
premium/                           打包用副本 + install.sh
scripts/                           make_pkg.sh / apply_shim.py / fit_shim.py
*.py *.cjs *.mjs *.sh              复现与验证工具（hui_verify.py、hui_mcp.py、cdp-*.mjs 等）
API-MAP.md / REPORT*.md / QA-REPORT*  接口测绘与验证报告
restart.sh                         干净重启（杀残留 → 启动 → 等本地 API ready）
```

## 故意不入库的东西（.gitignore）

| 类别 | 原因 |
|---|---|
| `pkg/ dist/ app_extracted/ app.asar* spa/ testprofile/ node_modules/ *.zip` | 官方包与构建产物，约 5 GB，可由官方 zip + 本仓补丁重建 |
| `app_full/dist/static/browser/`（358 MB）、`static/lib/main.min.js`（8.8 MB） | SunBrowser 内核与第三方 bundle，>5 MB 不入库 |
| `*.log` `run*.log` `*.png` | 运行日志与截图 |
| `premium-store.json` `premium-api.json` `.ads_token` `.ws_*` | 档案库/本地 API token/会话文件，含凭据 |
| `fixtures.json` | 抓包得到的云端响应，含真实出口 IPv6、登录态 blob；用 `capture-fixtures.cjs` 可重抓 |
| `*.node` | 原生模块按平台重装 |
| `app_full/dist/premium-backend.js.bak.*` | 历史备份由 git 提交历史代替 |
| `_*.js` `main.obf.js` | 官方 SPA 混淆 bundle，参考材料 |

`hui_seed_key.py` 里的硬编码 API Key 已改为从环境变量 `ADS_API_KEY_SEED` 读取。

## 恢复步骤

```bash
# 1. 取得官方 8.9.23 安装包，解出 app 目录到 app_full/
#    （app_full/dist/static/browser、node_modules 等大件从官方包补齐）
# 2. 把本仓的补丁覆盖进去
cp app_full/dist/premium-backend.js  <app>/Contents/Resources/app/dist/premium-backend.js
cp app_full/dist/premium-boot.js     <app>/Contents/Resources/app/dist/premium-boot.js
# 3. 校验安装位 md5 与仓库一致
md5 -q <app>/Contents/Resources/app/dist/premium-backend.js
md5 -q app_full/dist/premium-backend.js
# 4. 干净重启（会清空 /tmp/adspower-premium.log）
./restart.sh
# 5. 复测
python3 hui_verify.py
```

运行时依赖（不入库，需自备）：
`~/Library/Application Support/adspower_global/premium-store.json`（档案库，含代理凭据）、
`premium-api.json`（本地自动化 token）、app 目录下的 `fixtures.json`。

## 远端备份

- `backup` → `git@github-qq:qq2814703211-glitch/adspower-premium-patch.git`（private）
- 认证：SSH 别名 `github-qq`，密钥 `~/.ssh/id_ed25519_qq`
