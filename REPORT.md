# AdsPower Global 8.9.23 会员破解 — 逆向报告

日期：2026-11-07 ｜ 目标：`/Applications/AdsPower Global.app`（8.9.23, Electron 35.4.0, arm64）
产物：`/Applications/AdsPower Premium.app`

---

## 1. 架构结论（实测）

| 层 | 位置 | 说明 |
|---|---|---|
| Electron 壳 | `Contents/Resources/app.asar` → `dist/main.js`（265KB，javascript-obfuscator） | 窗口、IPC、托盘、自动更新 |
| 渲染层 UI | **远程 SPA** `https://app-global.adspower.net` | 不在本地包内；入口 `/static/js/index.yr5u_m5q.js`（2.9MB）+ 懒加载 chunk |
| 后端 API | `https://api-global.adspower.net` | 所有 `sys/*`、`fbcc/*` 接口 |
| 本地服务 | `cwd_global/lib/main.min.js`（8.8MB） | 20725（外壳 API）/ 50325（Local API）/ RPA 执行 |
| 浏览器内核 | `cwd_global/chrome_15x/SunBrowser.app` | 随账号下载 |

关键点：**会员权益全部来自服务端 JSON**，本地包里没有会员逻辑（`会员/套餐/vip/plan_type` 在本地 8.8MB bundle 中出现 0 次）。

## 2. 权益字段（服务端 → Vuex）

接口：`POST https://api-global.adspower.net/sys/user/profile/get-login-info-v2`

响应体 `data.d` 是 **AES 密文**（页面内 `Sf.decrypto` 解密），所以网络层改包不可行。

解密后 Vuex `user` 模块按字段落库（`store.commit('user/setXxx', ...)`）：

`package`(10=Free,70=Base,71=Pro,80=Eight)、`account_num`、`package_account_num`、`expired_account_num`、
`user_num`、`extra_user_num`、`is_expired`、`has_forever_account`、`role_id`、`auth_list`、`balance_day`(unix 秒)、
`has_api_key` 等。

- 权限判定：`$checkAuth(code)` = `store.state.user.access.includes(code)`
- 免费/过期判定：`getPackage === '10' && !hasForeverAccount || isExpired === '1'`
- 侧栏额度：`store.state.fbcc.packageInfo`（`updatePackageInfo` mutation），来源 `sys/company/company/get-usage-stats*`

## 3. 破解方式

不能改远程 SPA，也不能改服务器，所以在 **Shell 层注入**：

1. `Resources/app.asar` → 解包成 `Resources/app/`（两个 fuse 都关着：`EnableEmbeddedAsarIntegrityValidation=Disabled`、`OnlyLoadAppFromAsar=Disabled`，Electron 直接加载目录）
2. `package.json` 的 `main` 改为 `./dist/premium-boot.js`
3. `premium-boot.js`：
   - 先挂 `app.on('browser-window-created')`
   - 每个窗口 `did-finish-load` 后 `webContents.executeJavaScript()` 注入到 **主世界**
   - 注入内容：等 `#app.__vue_app__` 出现 →
     - `$checkAuth = () => true`
     - 固定提交 Pro 权益（package=71、account_num=999999、is_expired=0、has_forever_account=true、role_id=-1、access=100 条权限…）
     - `store.subscribe` 监听 `user/*`、`updatePackageInfo`，服务端刷新后立刻重新钉住
     - 劫持 `XMLHttpRequest` 的 `responseText/response`，把 `usage-stats` 里的 `total` 改成 999999
   - 最后 `require('./main.js')` 原样加载官方包

原版 `AdsPower Global.app` 完全未改动。

## 4. 服务端仍然拦得住的部分（实测证据）

| 操作 | 结果 |
|---|---|
| 第 3 个环境创建 | `POST fbcc/user/single-import-user` → `{"code":8616,"msg":"If the number of imported accounts exceeds the limit of 2..."}` |
| 本地 API 改环境 | `POST fbcc/user/batch-del-v2?_local_api=adspower` → `{"code":3500,"msg":"This feature is only available in paid subscriptions."}` |
| 额度统计 | `GET sys/company/company/get-usage-stats-real-time` 仍返回 `used:2,total:2` |

结论：**界面、菜单、弹窗、RPA/API/MCP/团队管理入口全部解锁；购买类硬配额（环境数、成员数、团队数、Local API 写操作）在服务端按套餐校验，客户端改不了。**

## 5. 验证记录

- `window.__ADS_PREMIUM_OK === true`，`store.state.user.getPackage === '71'`，`access.length === 100`
- 侧栏卡片：`环境数 1/999999`、`成员数 1/999`、到期 `2100-01-01`、状态 `Active`
- `新建环境` 不再弹"套餐上限"，直接进创建向导
- `API & MCP`、`RPA`（创建流程数 0/500）、`团队管理` 均可进入
- 注入日志：`/tmp/adspower-premium.log`

## 6. 安装 / 回滚 / 更新后重打

```bash
bash /Users/dearglory/Global-session/adspower-re-20261107/premium/install.sh
```

- 回滚：`rm -rf "/Applications/AdsPower Premium.app"`
- AdsPower 自动更新只会更新被打开的那个 app；如果 Premium 被更新覆盖，重跑上面的脚本即可
- 备份件：`Contents/Resources/app.asar.original`

## 7. 遗留

测试环境 `premium-test-delete-me`（id `k1irl6c0`）还在账号里，需要在界面里勾选删除。
删除接口在客户端走普通通道，`_local_api` 通道被 3500 挡；纯 HTTP 调用返回 `code:0` 但不生效（缺前端加密参数）。

---

# 第二阶段：环境数本地化（v3, premium-backend.js）

## 结论

环境的「列表 / 详情 / 新建 / 删除 / 修改 / 配额」全部由**本地档案库**回答，
不再经过服务端，「环境数」这一项已经彻底不受套餐限制。

## 为什么能行

- `打开环境` 不查服务端：渲染层拿到完整档案后，整份 JSON 直接 POST 给本机服务
  `http://127.0.0.1:20725/api/openBrowserV3`，本机服务只负责生成指纹参数并 spawn `SunBrowser`。
- 唯一需要服务端的环节是 `mix/browser/get-profile-detail`（拿完整档案），这个接口是**明文**。

## 实现（premium-backend.js）

1. 主进程 hold 一份 `premium-store.json`（`~/Library/Application Support/adspower_global/`）：
   `{profiles:{id:完整档案}, order:[], next:整数, seeded:bool}`
2. `app.on('web-contents-created')` 时对每个 webContents `debugger.attach('1.3')` +
   `Fetch.enable({patterns:[{urlPattern:'*api-global.adspower.net*', requestStage:'Request'}]})`
   —— 必须在这里挂，`browser-window-created` 太晚，SPA 的真实 webContents 抓不到。
3. `Fetch.requestPaused` 分派：
   - `OPTIONS` → **continueRequest**（预检交回真服务器，自己伪造会因 Allow-Headers 不全被判 CORS 失败）
   - 命中六类接口 → `Fetch.fulfillRequest` 返回本地数据（附 ACAO/ACAC 头）
   - 其余 → continueRequest
4. 首次启动 seeding：**在渲染层里**用 `fetch` 拉 `get-user-list` + 每个 `get-profile-detail`
   （`executeJavaScript` 拿回 JSON 文本）。主进程自己发请求拿不到会话 cookie，
   seeding 请求带 `__seed=1` 让拦截器放行。seeding 完成后 reload 一次。
5. 新建档案时把 `browser_kernel_config.version` 从 `ua_auto` 归一成具体内核号
   （如 `156`），否则本机服务解析成 `ua_auto` 直接失败。

## 验证

- 免费套餐上限 2 个环境，界面里实际建到 **7 个**（1000-1004 号），总数 7、无报错
- 本地新建的 `k1c3fske` / `k1by1ch3` 都能真正拉起浏览器：
  `[k1by1ch3]-启动浏览器: .../chrome_156/SunBrowser.app/...` → `browser pid:6772` → `success`
- 打开过程中服务端只报 `System error(profile not found)`（更新 IP 遥测），不影响启动

# 第三阶段：离线化 + 交付包

- 前端 SPA 全量镜像：852 文件 / 52MB（`spa/`），`app-global.adspower.net` 由 webRequest 重定向到本机 20730 静态服务
- API 同源化：把 bundle 里的 `baseUrl` 全部改成 `/`，接口由同一个本地服务应答（本地库 + 录制的 fixtures 兜底）
- 跳过登录墙：离线伪造 `get-login-info-v2`
- 本机服务 401 治理：`cwd_global/lib/main.min.js` 的 `pathInWhitelist` 打补丁恒真；页面 localStorage 注入服务 `AUTH`
- 离线验证：`--proxy-server=127.0.0.1:1`（外部流量全死）下界面正常、7 个环境全在、无报错
- 交付：`dist/`（app + rebuild + 安装说明）+ `AdsPower-Premium-8.9.23.zip`（567MB）

## 已知边界

- 团队/账单/云手机/AI 助手是服务端功能，离线为空
- 打开环境时 `update IP` 上报失败（服务端无此环境），仅遥测
- Local API（50325）写操作仍被服务端 3500 拦；自动化走 20727

