# LocalAPI / MCP membership unlock — 本地服务层

**结论**：AdsPower 自带 LocalAPI（127.0.0.1:50325）和它的 MCP 服务端现在**不再依赖云端会员态**就能列环境、
建/改/删环境、开关环境。原先所有 `fbcc/local-api/*` 的 `code 3500`、`get-company-config` 30s 超时
（open-browser 因此报 `Profile does not exist`）都已消失。

## 机制

1. **云端替身（premium-backend.js，Electron 主进程）**
   在 `127.0.0.1:20731`（env `ADS_CLOUD_PORT` 可改）起一个 http 服务，用**同一个** `premium-store.json`
   内存对象作答，所以 LocalAPI 建/改/删的环境与 UI 里看到的是同一份数据（`createProfile/updateProfile/
   deleteProfiles` 复用，单一写者，不会互相覆盖）。应答 shape 用 AdsPower cloud 的原始字段
   （`user_id/serial_number/name/group_id/...`），v2 路由由本地服务自己改名成 `profile_id/profile_no/...`。

2. **shim（cwd_global/lib/main.min.js 顶部）**
   在本地服务进程里 patch `https.request` / `https.get`，只把「本地能答」的路径（`/fbcc/local-api/*`、
   `/fbcc/batch/*`、特定的 `/fbcc/user/*`、`get-company-config`、`get-login-info`、`cate-list`、
   `get-local-api-limit`、`get-val`）改写到 `127.0.0.1:20731`，改写时保留 path 里的 query、method、
   header、body，把 `protocol/hostname/host/port` 换成 http + 本地端口，并去掉 TLS 相关字段与 `agent`。
   兼容 `https.request(url, opts, cb)`、`https.request(url, cb)`、`https.request(opts, cb)` 三种调用形。

3. **其余路径原样走真云端**——不是「转发服务」，是**根本不改写**：shim 直接把原参数交给原来的
   `https.request`，因此不必重放 body/header，也不会和真实登录态打架。已用单测证明：
   `shim_test2.cjs` 里 1 条本地路径打到 20731，3 条非清单路径（含另一个 host）落到原函数。

4. **幂等**：shim 带 `ADS-CLOUD-STUB-SHIM` 标记 + `https.request.__adsCloudStubShim`，
   `apply_shim.py` 见到标记就跳过；`patchServicePaths()` 每次启动只做原有的两处替换，不会重复插入。

## 本地应答的云端路径（实测命中）

```
sys/config/global-val/get-local-api-limit          sys/config/global-val/get-val
sys/application/application/cate-list              sys/user/profile/get-login-info
sys/company/company/get-company-config
fbcc/local-api/get-user-list                       fbcc/user/get-user-list（acc_id 查编号）
fbcc/user/get-open-user-list                       fbcc/user/get-open-app-list
fbcc/local-api/user-detail                         fbcc/local-api/batch-get-user-agent-by-api
fbcc/local-api/get-sys-user-group-list-by-api      fbcc/batch/get-batch-list
fbcc/batch/get-user-batch-list                     fbcc/batch/get-user-batch-count
fbcc/batch/create-batch                            fbcc/local-api/update-batch-name
fbcc/local-api/list-fbcc-user-tag-by-api           fbcc/local-api/list-fbcc-user-recycle-by-api
fbcc/local-api/get-proxy-list-by-api               fbcc/local-api/get-traffic-usage-by-api
fbcc/local-api/get-user-fb-list                    fbcc/local-api/fbbird-user-list
fbcc/local-api/get-sys-user-list-by-api
fbcc/user/create-user（+single-import-user）        fbcc/user/update-user（+update-user-info）
fbcc/user/batch-del（+batch-del-v2/delete）         fbcc/user/get-user-count
fbcc/user/check-security-lock-account（+check-user-show-tips/none-exists）
fbcc/local-api/create|update|delete-proxy-by-api    fbcc/local-api/batch-update-fingerprint-by-api
（兜底：/fbcc/local-api/* 与 /fbcc/batch/* 下未显式实现的路由返回空列表，不再 404）
```

仍原样转发真云端的例子：`sys/user/passport/login`、`client/sys-client-version/get-version`、
`client/ip/log-ip`、`sys/config/ip/get-visitor-ip`、`mix/browser/get-profile-detail`，以及
`api.adspower.net` / `api.adspower.com` 等其它 host。

## 验收（本轮最终代码，重启后跑的）

| 项 | 结果 | 证据 |
|---|---|---|
| v1 `GET /api/v1/user/list` | PASS | `code=0`，4 行，`total=4` |
| v2 `POST /api/v2/browser-profile/list` | PASS | `code=0`，4 行，含 `profile_id/profile_no/profile_name/group_id/open_status` |
| `GET /api/v1/group/list` / `GET /api/v2/user-group/list` | PASS | `code=0`，2 个分组（未分组 + QA-OK） |
| `POST /api/v2/browser-profile/create` | PASS | `code=0`，`data.profile_id`，store 新增 |
| `POST /api/v2/browser-profile/update` | PASS | `code=0`，store 里 `name`/`remark` 都变（list 读回一致） |
| `POST /api/v2/browser-profile/delete` | PASS | `code=0`，store 回到 4 个 |
| `POST /api/v2/browser-profile/start` | PASS | `code=0`，`ws.puppeteer=ws://127.0.0.1:64xxx/...`，chrome 进程 13→22 |
| `POST /api/v2/browser-profile/stop` | PASS | `code=0`，进程 22→13 |
| `GET /api/v1/browser/local-active` | PASS | `code=0`，列出正在开的环境 |
| MCP 全链 | PASS | open-browser(profile_no=1003) → connect-browser-with-ws → navigate → get-page-visible-text → evaluate-script(`false | MacIntel`) → screenshot → close-browser，13→22→13 |
| 只读扇扫 13 条路由 | 12 条 `code=0` | 见下「已知例外」 |

### 已知例外（都不是本次改动引入的）

1. `localapi3.py` 第 4 步用的 `/api/v2/browser-profile/detail` **这个 build 里没有这个路由**
   （main.min.js 的 router 只注册到 `.../cookies /ua /download-kernel /stop-all /kernels /update-patch`），
   服务端直接回 `Not Found`；同时它用的参数 `profile_name` 在 8.9.23 里也不存在（真名是 `name`，
   `profile_name` 在整个 main.min.js 里 0 次出现）。所以那一行打印的「改名生效=False」是脚本契约问题，
   不是功能问题——用 `name` 复验（`localapi3b.py` / `localapi_update.py`）两者都是 True。
2. `POST /api/v2/browser-profile/stop-all` 返回 `{"data":{"code":0,"msg":"success"},"status":200}`
   （少了外层 `code`）。它走的是本地 20725 的 `api/stopAllBrowser` 自调用，**不经过云端**，
   是 app 自己的包装问题，与会员门禁无关（改前也一样）。

## 改动文件

- `app_full/dist/premium-backend.js`（唯一源）→ 已 `cp` 到
  `/Applications/AdsPower Premium.app/Contents/Resources/app/dist/premium-backend.js`
  - 新增 `local cloud stand-in` 段（stub server + `cloudAnswer` + `stubRow/stubProfileFull/stubFilter`）
  - `createProfile` / `updateProfile` 兼容 LocalAPI 的字段名（`username`/`remark`/`openfb_urls`/
    `sys_app_cate_id`/`user_proxy_config` 字符串）
  - `app.whenReady()` 里 `startCloudStub()`
  - 备份：`premium-backend.js.bak.20261120`
- `~/Library/Application Support/adspower_global/cwd_global/lib/main.min.js`
  - 顶部插入 shim（`/*! ADS-CLOUD-STUB-SHIM v1 */`），备份 `main.min.js.bak.20261120`
- 工作区脚本（工具，不是产品代码）：`shim_prepend.js`、`apply_shim.py`、`cloud_stub_block.js`、
  `apply_stub.py`、`shim_test.cjs`、`shim_test2.cjs`、`localapi_all.py`、`localapi_update.py`、
  `localapi3b.py`、`sweep_readonly.py`、`cleanup_tmp.py`、`final_run.py`、`final_run2.py`

## 收尾状态

- app 在跑：pid 3260（`AdsPower Premium.app`），20731 在听
- `premium-store.json`：4 个环境 `k17obypp / k1juyika / k1irl6c0 / k1iot8s7`，名字/编号/分组与改动前一致
  （`next` 从 1004 涨到 1010，是测试建号留下的编号空洞，不影响既有环境）
- 无遗留浏览器进程（`pgrep -f user-data-dir` = 13，与基线一致）
- `/tmp/adspower-premium.log`：`CLOUD-STUB-MISS` 0 条、`CLOUD-STUB-ERR` 0 条，133 次命中
- UI 环境列表仍是 4 行、`总数 4`、无错误弹窗（截图 `/tmp/ads-ui-final.png`）
