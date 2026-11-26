# AdsPower 前端接口清单（静态提取）

> 从 AdsPower 桌面端前端 bundle 静态提取的 `api-global.adspower.net` 接口清单。
> 生成方式：正则扫描 + 对象字面量归属分析（见文末「提取方法与可信度」），**未发起任何网络请求**。

| 项 | 值 |
| --- | --- |
| 覆盖 host | `api-global.adspower.net`（代码中的 `baseUrl.adsPowerNewGlobal`；同一常量表还含 `api.adspower.net` / `api.adspower.com` / `api-vn.adspower.net` 等区域 host，路径相同） |
| 唯一路径 | 511 条 |
| 来源文件 | `spa/static/js/` 下全部 203 个 chunk（24MB，含主 chunk `_fa53b` 与按路由映射的页面 chunk）、`app_extracted/dist/static/lib/main.min.js`（Electron 主进程/本地 API，8.8MB）、`_bundles.DKYMu7nB.js`（纯 vendor，0 条）、`spa_index.js`（启动壳，0 条） |
| 未纳入 | 本地接口 `/api/*`（`http://127.0.0.1:<port>/api/...`，如 `openBrowserV3`、`checkKernelUninstall`）、第三方 host（`logger.adspower.net`、`ip-scan.adspower.net`、`w3.adspower.net`） |

## 0. 口径

- **路径**：代码里普遍写成不带前导 `/` 的相对路径（`fbcc/user/get-user-list`），个别带 `/`；本表统一去掉前导 `/`。
- **方法**：`GET`/`POST` 为调用点显式声明的 `method:`（或 registry 表声明）；带 `*` 的表示从函数名/同义路径推断，未见显式 `method`。
- **去重**：`?e=1`（加密开关）、`?_local_api=adspower`（走本地代理）等查询串已剥离后合并；`${...}` 模板段归一为 `{param}`。
- **调用时机**：只有能从调用点上下文判断时才填，其余留 `—`。页面级组件多为懒加载 chunk（本次未下载），因此「环境列表/新建环境」类时机属于**结构推断**，不是运行时观测。
- **`user/...` 前缀**：bundle 里 `user/passport/handleLogin`、`user/setAccountNum` 这类 camelCase 名字是 Vuex 命名空间里的 action/mutation，**不是 HTTP 路径**，已全部剔除；真正的登录接口是 `sys/user/passport/*`。

## 1. 接口总表（按功能区域）

区域顺序：鉴权 → 用户 → 公司 → 环境 → 分组 → 标签 → 代理 → 内核 → 钱包 → 通知 → AI → RPA → 同步 → 其他。

| 区域 | 条数 | 说明 |
| --- | ---: | --- |
| 鉴权 | 58 | 登录/注册/改密/二次验证/设备与实名，路由守卫与登录页依赖 |
| 用户 | 83 | 账号资料、偏好、团队、子账号角色 |
| 公司 | 35 | 公司配置、套餐、用量、注销、发票 |
| 环境 | 123 | 环境（profile）增删改查、导入导出、启动参数与运行态回写 |
| 分组 | 25 | 环境分组（batch）树与批量归档 |
| 标签 | 20 | 环境标签（tag） |
| 代理 | 43 | 代理资源、代理产品、代理流量、出口 IP 探测 |
| 内核 | 9 | 浏览器内核/客户端版本与白名单 |
| 钱包 | 19 | 支付、充值、优惠券、自动扣款、兑换码 |
| 通知 | 12 | 站内公告、banner、站内信 |
| AI | 4 | AI 额度/积分商品 |
| RPA | 34 | RPA 流程、模板、分享、OSS |
| 同步 | 4 | 环境文档/运行数据同步、关闭上报 |
| 其他 | 42 | 配置中心、应用中心、上传工具、埋点日志 |

### 1.1 鉴权（58）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `sys/admin/admin-change/result` | POST | 鉴权 | spa [_a5a63] | 「audit（`/audit`）」页内直调 |
| `sys/admin/admin-change/send-email-code` | POST | 鉴权 | spa [_a5a63] | 「audit（`/audit`）」页内直调 |
| `sys/admin/admin-change/send-phone-code` | POST | 鉴权 | spa [_a5a63] | 「audit（`/audit`）」页内直调 |
| `sys/admin/admin-change/submit` | POST | 鉴权 | spa [_a5a63] | 「audit（`/audit`）」页内直调 |
| `sys/admin/admin-change/submit-old-id-card` | POST | 鉴权 | spa [_a5a63] | 「audit（`/audit`）」页内直调 |
| `sys/admin/admin-change/upload` | POST | 鉴权 | spa [_a5a63] | 「audit（`/audit`）」页内直调 |
| `sys/admin/admin-change/verify-admin-change-code` | POST | 鉴权 | spa [_a5a63] | 「audit（`/audit`）」页内直调 |
| `sys/admin/admin-change/verify-email-admin-code` | POST | 鉴权 | spa [_a5a63] | 「audit（`/audit`）」页内直调 |
| `sys/admin/admin-change/verify-old-id-card-code` | POST | 鉴权 | spa [_a5a63] | 「audit（`/audit`）」页内直调 |
| `sys/config/page-verify/verify` | GET | 鉴权 | spa | — |
| `sys/safety/tfa/bind-tfa-secret` | POST | 鉴权 | spa [_2eef8] | 「personalSettings（`/personalSettings`）」页内直调 |
| `sys/safety/tfa/get-member-tfa-secret` | POST | 鉴权 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/safety/tfa/get-tfa-secret` | POST | 鉴权 | spa [_2eef8] | 「personalSettings（`/personalSettings`）」页内直调 |
| `sys/safety/tfa/reset-member-tfa-secret` | POST | 鉴权 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/safety/tfa/unbind-tfa-secret` | POST | 鉴权 | spa [_2eef8] | 「personalSettings（`/personalSettings`）」页内直调 |
| `sys/safety/user/authentication` | POST | 鉴权 | spa | — |
| `sys/safety/user/check-authentication` | GET | 鉴权 | spa | — |
| `sys/safety/user/send-auth-code` | POST | 鉴权 | spa | — |
| `sys/user/api/check-api-key` | GET* | 鉴权 | main | — |
| `sys/user/device/get-all` | POST | 鉴权 | spa | — |
| `sys/user/device/get-member-all` | POST | 鉴权 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/user/device/revoke` | POST | 鉴权 | spa | — |
| `sys/user/device/revoke-member` | POST | 鉴权 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/user/duo-plus/get-login-url` | GET | 鉴权 | spa | — |
| `sys/user/id-card/auth` | POST | 鉴权 | spa | — |
| `sys/user/id-card/send-verify` | POST | 鉴权 | spa | — |
| `sys/user/kyc/reset-verify` | POST* | 鉴权 | spa | — |
| `sys/user/passport/authorized-login` | POST | 鉴权 | spa | — |
| `sys/user/passport/cancel-destroy` | POST | 鉴权 | spa | — |
| `sys/user/passport/check-account` | POST | 鉴权 | registry | — |
| `sys/user/passport/check-need-verify-v2` | POST | 鉴权 | spa | 登录页（判断二次验证） |
| `sys/user/passport/forget-pwd-send-email` | POST | 鉴权 | spa | — |
| `sys/user/passport/get-authorized-url` | GET | 鉴权 | spa | — |
| `sys/user/passport/login` | POST | 鉴权 | main | — |
| `sys/user/passport/login-user` | POST | 鉴权 | registry | — |
| `sys/user/passport/login-v3` | POST | 鉴权 | spa | 登录页（提交登录） |
| `sys/user/passport/record-source` | POST | 鉴权 | spa | — |
| `sys/user/passport/register-by-token-v2` | POST | 鉴权 | spa | — |
| `sys/user/passport/register-user` | POST | 鉴权 | registry | — |
| `sys/user/passport/register-v2` | POST | 鉴权 | spa | — |
| `sys/user/passport/reset-login-password` | POST | 鉴权 | registry | — |
| `sys/user/passport/reset-pass-send-phone-v2` | POST | 鉴权 | spa | — |
| `sys/user/passport/reset-password` | POST | 鉴权 | spa | — |
| `sys/user/passport/send-active-email` | GET | 鉴权 | spa | — |
| `sys/user/passport/send-reg-code-v2` | POST | 鉴权 | spa | — |
| `sys/user/passport/send-register-user-code` | POST | 鉴权 | registry | — |
| `sys/user/passport/send-reset-password-email` | POST | 鉴权 | spa | — |
| `sys/user/passport/send-reset-password-phone` | POST | 鉴权 | registry | — |
| `sys/user/passport/send-third-bind-login-email-code` | POST | 鉴权 | spa | — |
| `sys/user/passport/send-val-code-phone` | POST* | 鉴权 | spa | — |
| `sys/user/passport/send-validate-code-phone` | POST | 鉴权 | registry | — |
| `sys/user/passport/send-validate-code-v2` | POST | 鉴权 | spa | 登录页（发验证码） |
| `sys/user/passport/set-sys-info` | POST | 鉴权 | spa | — |
| `sys/user/passport/third-bind-login` | POST | 鉴权 | spa | — |
| `sys/user/passport/third-login` | POST | 鉴权 | spa | — |
| `sys/user/passport/third-register-v2` | POST | 鉴权 | spa | — |
| `sys/user/passport/update-reset-group` | POST | 鉴权 | spa | — |
| `sys/user/passport/verify-password-code` | POST | 鉴权 | spa | — |

### 1.2 用户（83）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `sys/admin/role/add` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/add-user-v2` | POST* | 用户 | spa | — |
| `sys/admin/role/add-user-v3` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/create-user-by-invite` | POST* | 用户 | spa | — |
| `sys/admin/role/create-user-by-invite-v2` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/del` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/destroy-sys-user-v2` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/get-company-auth` | GET | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/get-email-suffix-list` | GET | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/get-identity-list` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/get-list` | GET | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/get-user-count` | GET | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/get-user-list` | GET | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/query-user` | GET | 用户 | registry | — |
| `sys/admin/role/reset-invite` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/reset-password-v2` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/save-role-auth` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/update` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/update-batch` | POST* | 用户 | spa | — |
| `sys/admin/role/update-batch-v2` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/update-user-role-v2` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/role/update-user-v2` | POST* | 用户 | spa | — |
| `sys/admin/role/update-user-v3` | POST | 用户 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `sys/admin/user-opt-log/get-list` | GET | 用户 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `sys/admin/user-opt-log/get-list-count` | GET | 用户 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `sys/admin/user-opt-log/report-opt-log` | POST | 用户 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `sys/team/team/check-can-create-team` | GET | 用户 | spa | — |
| `sys/team/team/check-can-delete-team` | POST | 用户 | spa | — |
| `sys/team/team/create-team` | POST | 用户 | spa | — |
| `sys/team/team/delete-team` | POST | 用户 | spa | — |
| `sys/team/team/get-count` | GET | 用户 | spa | 页面启动（团队切换器） |
| `sys/team/team/get-list` | GET | 用户 | spa | 页面启动（团队切换器） |
| `sys/team/team/is-default` | GET | 用户 | spa | — |
| `sys/team/team/switch-team` | POST | 用户 | spa | — |
| `sys/user/info/get-my-api-key` | GET | 用户 | spa+main | — |
| `sys/user/notice/agreement-list` | GET | 用户 | spa | — |
| `sys/user/partner-share/get-authorized-status` | GET | 用户 | spa | — |
| `sys/user/partner-share/get-info` | GET | 用户 | spa | — |
| `sys/user/partner-share/get-jump-url` | GET | 用户 | spa | — |
| `sys/user/partner-share/get-login-url` | GET | 用户 | spa | — |
| `sys/user/partner-share/get-partner-ranking` | GET | 用户 | spa | — |
| `sys/user/profile/api-key` | GET | 用户 | spa | — |
| `sys/user/profile/bind-email-v2` | POST | 用户 | spa | — |
| `sys/user/profile/bind-new-phone-change-send-v2` | POST | 用户 | spa | — |
| `sys/user/profile/bind-phone` | POST | 用户 | spa | — |
| `sys/user/profile/bind-send-phone-v2` | POST | 用户 | spa | — |
| `sys/user/profile/bind-third-party` | POST | 用户 | spa | — |
| `sys/user/profile/bind-user-phone` | POST | 用户 | registry | — |
| `sys/user/profile/change-bind-phone` | POST | 用户 | spa | — |
| `sys/user/profile/change-email` | POST | 用户 | spa | — |
| `sys/user/profile/change-password` | POST | 用户 | registry | — |
| `sys/user/profile/check-behavior` | GET | 用户 | spa | — |
| `sys/user/profile/check-bound-phone` | POST | 用户 | spa | — |
| `sys/user/profile/check-code-with-change-email` | POST | 用户 | spa | — |
| `sys/user/profile/complete-onboarding-v2` | POST | 用户 | spa | — |
| `sys/user/profile/get-login-info` | GET | 用户 | main | — |
| `sys/user/profile/get-login-info-v2` | POST | 用户 | spa | 页面启动（路由守卫，拿身份/套餐后放行） |
| `sys/user/profile/get-package-info` | GET | 用户 | spa | 页面启动（套餐/额度卡片） |
| `sys/user/profile/get-profile` | GET | 用户 | spa | 页面启动（个人资料） |
| `sys/user/profile/get-user-custom-column` | GET | 用户 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `sys/user/profile/list-column-quick` | GET | 用户 | spa | 环境列表（自定义列） |
| `sys/user/profile/logout` | GET | 用户 | spa | 退出登录 |
| `sys/user/profile/query-bind-phone` | GET | 用户 | registry | — |
| `sys/user/profile/send-bind-email-v2` | POST | 用户 | spa | — |
| `sys/user/profile/send-bind-phone` | POST | 用户 | registry | — |
| `sys/user/profile/send-bind-tfa-email` | POST | 用户 | spa | — |
| `sys/user/profile/send-bind-tfa-phone` | POST | 用户 | spa | — |
| `sys/user/profile/send-change-bind-new-phone` | POST | 用户 | registry | — |
| `sys/user/profile/send-change-bind-old-phone-v2` | POST | 用户 | spa | — |
| `sys/user/profile/send-code-with-change-email` | POST | 用户 | spa | — |
| `sys/user/profile/send-code-with-change-user-email` | POST | 用户 | registry | — |
| `sys/user/profile/set-password-v2` | POST | 用户 | spa | — |
| `sys/user/profile/switch-line-get-token` | GET | 用户 | spa | 页面启动（仅桌面端，切换线路换 token） |
| `sys/user/profile/unbind-account-v2` | POST | 用户 | spa | — |
| `sys/user/profile/unbind-third-party` | POST | 用户 | spa | — |
| `sys/user/profile/update-column-quick` | POST | 用户 | spa | — |
| `sys/user/profile/update-password` | POST | 用户 | spa | — |
| `sys/user/profile/update-password-v2` | POST | 用户 | spa | — |
| `sys/user/profile/update-profile` | POST | 用户 | spa | — |
| `sys/user/profile/update-user-email` | POST | 用户 | registry | — |
| `sys/user/user/preferences` | GET | 用户 | spa | 页面启动（表格/界面偏好） |
| `sys/user/user/update-preferences` | POST | 用户 | spa | — |
| `sys/user/user/user-feedback` | POST | 用户 | spa | — |

### 1.3 公司（35）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `sys/admin/company/get-account-package-list` | GET | 公司 | spa | — |
| `sys/admin/company/get-exceeded-user-list` | GET | 公司 | spa | — |
| `sys/admin/company/get-expired-account-buy-limit` | GET | 公司 | spa | — |
| `sys/admin/company/get-info` | GET | 公司 | spa | — |
| `sys/admin/company/get-proxy-info` | GET | 公司 | spa | — |
| `sys/admin/company/get-temp-user-package-list` | GET | 公司 | spa | — |
| `sys/admin/company/get-trail-company-info` | GET | 公司 | spa | — |
| `sys/admin/company/get-wallet-info` | GET | 公司 | spa | — |
| `sys/company/ab/get-info` | GET | 公司 | spa | — |
| `sys/company/company/agree` | GET | 公司 | spa | — |
| `sys/company/company/change-name` | POST | 公司 | spa | — |
| `sys/company/company/free-trial-eight-v2` | POST | 公司 | spa | — |
| `sys/company/company/free-trial-package-info` | POST* | 公司 | spa | — |
| `sys/company/company/free-trial-package-info-eight` | POST* | 公司 | spa | — |
| `sys/company/company/free-trial-package-info-eight-v2` | POST | 公司 | spa | — |
| `sys/company/company/free-trial-qyweixin` | GET | 公司 | spa | — |
| `sys/company/company/free-trial-qyweixin-status` | GET | 公司 | spa | — |
| `sys/company/company/get-all-list` | GET | 公司 | spa | — |
| `sys/company/company/get-chat-type-config` | GET | 公司 | spa | — |
| `sys/company/company/get-company-config` | GET | 公司 | spa+main | 页面启动后（公司级配置，被 getCompanyOpenFbConfig 解构） |
| `sys/company/company/get-company-package-type` | GET | 公司 | spa | — |
| `sys/company/company/get-manager-data` | GET | 公司 | spa | — |
| `sys/company/company/get-repo-info` | GET | 公司 | spa | — |
| `sys/company/company/get-usage-stats` | GET | 公司 | spa | — |
| `sys/company/company/get-usage-stats-real-time` | GET | 公司 | spa | — |
| `sys/company/company/update-company-config` | POST | 公司 | spa | — |
| `sys/company/company/upgrade-notice` | GET | 公司 | spa | — |
| `sys/company/destroy/check` | GET | 公司 | spa | — |
| `sys/company/destroy/confirm` | POST | 公司 | spa | — |
| `sys/company/destroy/send-code` | POST | 公司 | spa | — |
| `sys/company/destroy/verify` | POST | 公司 | spa | — |
| `sys/company/invoice/submit` | POST | 公司 | spa | — |
| `sys/company/order/count` | GET* | 公司 | spa | — |
| `sys/company/order/details` | GET* | 公司 | spa | — |
| `sys/company/order/{param}` | GET | 公司 | spa [_d0e38] | 「costCenter（`/costCenter`）」页内直调 |

### 1.4 环境（123）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `client/fbcc-user-extend/update` | POST* | 环境 | main | 打开/关闭环境（改写到 mix/browser/sync-profile-browser-data） |
| `client/fbcc-user-extend/update-action-data` | POST* | 环境 | main | 关闭环境上报（改写到 mix/browser/report-closed） |
| `client/fbcc-user-v2/latest-ip-update` | POST* | 环境 | main | 打开环境（改写到 mix/browser/update-profile-latest-ip） |
| `client/fbcc-user-v2/update` | POST* | 环境 | main | 打开/关闭环境（改写到 mix/browser/sync-profile-browser-data） |
| `client/fbcc-user/update` | POST* | 环境 | main | 打开/关闭环境（改写到 mix/browser/sync-profile-browser-data） |
| `client/ip/log-ip` | POST* | 环境 | main | 出口 IP 上报（改写到 mix/browser/log-ip） |
| `client/log/data-log` | POST* | 环境 | main | — |
| `client/log/open-monitor` | POST | 环境 | spa+main | 打开/关闭环境（客户端埋点） |
| `client/log/update-action-data` | POST | 环境 | spa | — |
| `client/record-data/log` | POST | 环境 | spa | — |
| `client/sms/get-phone-area-list` | GET | 环境 | spa | — |
| `fbcc/action-log/get-count` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/action-log/get-list` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/action-log/info` | POST | 环境 | spa | — |
| `fbcc/action-log/log` | POST | 环境 | spa+main | — |
| `fbcc/download/export-task-active` | GET | 环境 | spa | 环境列表（导出任务轮询） |
| `fbcc/download/export-task-active-num` | GET | 环境 | spa | — |
| `fbcc/download/export-task-cancel` | POST | 环境 | spa | — |
| `fbcc/download/export-task-ending` | GET | 环境 | spa | — |
| `fbcc/download/export-task-ending-num` | GET | 环境 | spa | — |
| `fbcc/download/export-task-remove` | POST | 环境 | spa | — |
| `fbcc/local-api/batch-get-user-agent-by-api` | GET | 环境 | main | — |
| `fbcc/local-api/batch-update-fingerprint-by-api` | GET | 环境 | main | — |
| `fbcc/local-api/create-proxy-by-api` | POST | 环境 | main | — |
| `fbcc/local-api/create-sys-user-by-api` | POST | 环境 | main | — |
| `fbcc/local-api/delete-proxy-by-api` | POST | 环境 | main | — |
| `fbcc/local-api/delete-sys-user-by-api` | POST | 环境 | main | — |
| `fbcc/local-api/fbbird-user-list` | GET | 环境 | main | — |
| `fbcc/local-api/get-proxy-list-by-api` | POST | 环境 | main | — |
| `fbcc/local-api/get-sys-user-group-list-by-api` | GET | 环境 | main | — |
| `fbcc/local-api/get-sys-user-list-by-api` | GET | 环境 | main | — |
| `fbcc/local-api/get-user-fb-data` | POST | 环境 | main | — |
| `fbcc/local-api/get-user-fb-list` | GET | 环境 | main | — |
| `fbcc/local-api/get-user-list` | GET | 环境 | main | — |
| `fbcc/local-api/get-user-open-info` | POST | 环境 | main | — |
| `fbcc/local-api/reset-password-by-api` | POST | 环境 | main | — |
| `fbcc/local-api/share-account-by-api` | POST | 环境 | main | — |
| `fbcc/local-api/update-batch-name` | POST | 环境 | main | — |
| `fbcc/local-api/update-proxy-by-api` | POST | 环境 | main | — |
| `fbcc/local-api/update-sys-user-by-api` | POST | 环境 | main | — |
| `fbcc/local-api/user-detail` | GET | 环境 | main | — |
| `fbcc/local-browser/start` | POST | 环境 | main | — |
| `fbcc/login-log/get-login-log-count` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/login-log/get-login-log-list` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/number/update` | POST | 环境 | spa | — |
| `fbcc/openfb-log/get-open-count` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/openfb-log/get-openator-list` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/openfb-log/get-openfb-list` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/tab/update` | POST | 环境 | spa | — |
| `fbcc/task/cancel-task` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/task/cancel-waiting-task` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/task/get-task-count` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/task/get-task-list` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/task/get-wait-task-count` | GET | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/task/retry-task` | POST | 环境 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/user/batch-authorization-user` | POST | 环境 | spa | — |
| `fbcc/user/batch-del` | POST | 环境 | main | — |
| `fbcc/user/batch-del-browser-cache` | POST | 环境 | spa | — |
| `fbcc/user/batch-del-v2` | POST | 环境 | spa | 环境列表（批量删除） |
| `fbcc/user/batch-update-fingerprint` | POST | 环境 | spa | — |
| `fbcc/user/check-hard-delete-list` | GET* | 环境 | main | — |
| `fbcc/user/check-security-lock-account` | POST | 环境 | spa+main | — |
| `fbcc/user/check-share-account` | POST | 环境 | spa | — |
| `fbcc/user/check-share-unique` | POST | 环境 | spa | — |
| `fbcc/user/check-task` | GET | 环境 | spa | — |
| `fbcc/user/check-user-show-tips` | POST | 环境 | spa | — |
| `fbcc/user/copy-user` | POST | 环境 | spa | — |
| `fbcc/user/create-task` | POST | 环境 | spa | — |
| `fbcc/user/create-user` | POST | 环境 | main | 新建环境（提交） |
| `fbcc/user/custom-column` | POST | 环境 | spa | — |
| `fbcc/user/del-recycle-user-v2` | POST | 环境 | spa | — |
| `fbcc/user/excel-update-user` | POST | 环境 | spa | — |
| `fbcc/user/export-user-list` | POST | 环境 | spa | 环境列表（导出） |
| `fbcc/user/fe-export-user-list` | POST* | 环境 | main | — |
| `fbcc/user/get-fb-basic-data` | POST | 环境 | spa | — |
| `fbcc/user/get-open-app-list` | GET | 环境 | spa+main | 打开环境（启动时同步应用） |
| `fbcc/user/get-open-user-list` | GET | 环境 | main | 打开环境（批量取待启动环境） |
| `fbcc/user/get-user-count` | POST | 环境 | spa | 环境列表（计数徽标） |
| `fbcc/user/get-user-del-count` | GET | 环境 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/user/get-user-del-list` | GET | 环境 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/user/get-user-extra-list` | POST | 环境 | spa | 环境列表（额外字段补齐） |
| `fbcc/user/get-user-fb-data` | POST | 环境 | spa | — |
| `fbcc/user/get-user-list` | GET/POST | 环境 | spa+main | 环境列表（分页拉取） |
| `fbcc/user/get-user-open-info` | POST | 环境 | spa | 打开环境（启动参数聚合） |
| `fbcc/user/get-user-share-log-count` | GET | 环境 | spa | 环境列表（共享角标） |
| `fbcc/user/get-user-share-log-list` | GET | 环境 | spa | — |
| `fbcc/user/get-user-task-info` | POST | 环境 | spa | — |
| `fbcc/user/import-task-active` | GET | 环境 | spa | 环境列表（导入任务轮询） |
| `fbcc/user/import-task-active-num` | GET | 环境 | spa | — |
| `fbcc/user/import-task-cancel` | POST | 环境 | spa | — |
| `fbcc/user/import-task-ending` | GET | 环境 | spa | — |
| `fbcc/user/import-task-ending-num` | GET | 环境 | spa | — |
| `fbcc/user/import-task-remove` | POST | 环境 | spa | — |
| `fbcc/user/import-user` | POST | 环境 | spa | 环境列表（批量导入） |
| `fbcc/user/log-local-cache-clear-result` | POST* | 环境 | main | — |
| `fbcc/user/move-account` | POST | 环境 | spa | — |
| `fbcc/user/none-exists` | POST | 环境 | spa | — |
| `fbcc/user/rand-get-user-agent-v2` | POST | 环境 | spa | 新建环境（随机 UA） |
| `fbcc/user/random-fingerprint-v2` | POST | 环境 | spa | 新建环境（随机指纹） |
| `fbcc/user/recovery-user` | POST | 环境 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/user/share-account` | POST | 环境 | spa | — |
| `fbcc/user/share-account-revoke` | POST | 环境 | spa | — |
| `fbcc/user/single-import-user` | POST | 环境 | spa | — |
| `fbcc/user/ua-version-list-v2` | POST | 环境 | spa | 新建环境（UA 版本候选） |
| `fbcc/user/update-bookmark` | POST | 环境 | spa | — |
| `fbcc/user/update-country` | POST | 环境 | spa+main | — |
| `fbcc/user/update-rand-finger` | POST | 环境 | spa+main | — |
| `fbcc/user/update-ua` | POST | 环境 | spa | — |
| `fbcc/user/update-user` | POST | 环境 | main | — |
| `fbcc/user/update-user-batch` | POST | 环境 | spa+main | 环境列表（批量改分组） |
| `fbcc/user/update-user-batch-app-cate` | POST | 环境 | spa | — |
| `fbcc/user/update-user-info` | POST | 环境 | spa+main | 编辑环境（保存） |
| `fbcc/user/user-list-v2` | GET | 环境 | spa | — |
| `fbcc/user/webgl-unmasked-vendor-list-v2` | POST | 环境 | spa | 新建环境（WebGL 候选） |
| `mix/browser/abort-open` | POST | 环境 | spa | 打开环境（取消/失败中止） |
| `mix/browser/action-log` | POST | 环境 | spa | 打开环境（操作日志） |
| `mix/browser/get-profile-detail` | GET | 环境 | spa+main | 打开环境（读取启动配置） |
| `mix/browser/get-profile-opening-users` | POST | 环境 | spa | 打开环境（占用检查） |
| `mix/browser/log-ip` | POST* | 环境 | main | — |
| `mix/browser/open-monitor` | POST | 环境 | spa | 打开环境（启动过程埋点） |
| `mix/browser/update-profile-last-open-fb-time` | POST | 环境 | spa | 打开环境（回写最近打开时间） |
| `mix/browser/update-profile-latest-ip` | POST* | 环境 | main | 打开环境（最新 IP 回写） |
| `mix/browser/update-profile-rand-finger` | POST | 环境 | spa | 打开环境（随机指纹回写） |

### 1.5 分组（25）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `fbcc/batch/archive` | POST | 分组 | spa | — |
| `fbcc/batch/archive-check` | POST | 分组 | spa | — |
| `fbcc/batch/authorized-user` | POST | 分组 | spa | — |
| `fbcc/batch/cancel-archive` | POST | 分组 | spa | — |
| `fbcc/batch/cancel-recover` | POST | 分组 | spa | — |
| `fbcc/batch/create-batch` | POST | 分组 | spa+main | — |
| `fbcc/batch/delete-batch` | POST | 分组 | spa | — |
| `fbcc/batch/get-auth-user-list` | GET | 分组 | spa | — |
| `fbcc/batch/get-batch-count-v3` | GET | 分组 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `fbcc/batch/get-batch-fbcc-user-info` | GET | 分组 | spa | 环境列表（分组详情） |
| `fbcc/batch/get-batch-list` | GET | 分组 | spa+main | 环境列表（左侧分组树） |
| `fbcc/batch/get-batch-list-v3` | GET | 分组 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `fbcc/batch/get-recycle-batch-list` | GET | 分组 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/batch/get-role-list` | GET | 分组 | spa | — |
| `fbcc/batch/get-user-batch-auth-count-v2` | POST | 分组 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `fbcc/batch/get-user-batch-auth-list-v2` | POST | 分组 | spa [_4b65c] | 「companyMember（`/permission`）」页内直调 |
| `fbcc/batch/get-user-batch-count` | GET | 分组 | spa | 环境列表（分组计数） |
| `fbcc/batch/get-user-batch-info` | POST | 分组 | spa | — |
| `fbcc/batch/get-user-batch-list` | GET | 分组 | spa | 环境列表（分组内环境） |
| `fbcc/batch/merge-batch` | POST | 分组 | spa | — |
| `fbcc/batch/recover` | POST | 分组 | spa | — |
| `fbcc/batch/refresh-batch-info` | POST | 分组 | spa | — |
| `fbcc/batch/top-batch` | POST | 分组 | spa | — |
| `fbcc/batch/update-user-batch` | POST | 分组 | spa | — |
| `fbcc/batch/warehouse-query` | GET | 分组 | spa | — |

### 1.6 标签（20）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `client/fbcc-user-v2/tag-update` | POST* | 标签 | main | 环境标签变更 |
| `fbcc/local-api/create-fbcc-user-tag-by-api` | POST | 标签 | main | — |
| `fbcc/local-api/delete-fbcc-user-tag-by-api` | POST | 标签 | main | — |
| `fbcc/local-api/list-fbcc-user-tag-by-api` | GET | 标签 | main | — |
| `fbcc/local-api/update-fbcc-user-tag-by-api` | POST | 标签 | main | — |
| `fbcc/proxy-tag/add` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/proxy-tag/del` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/proxy-tag/get-count` | GET | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/proxy-tag/get-list` | GET | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/proxy-tag/replace-proxy-tag` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/proxy-tag/replace-proxy-tag-single` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/proxy-tag/update` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/tag/add` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/tag/del` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/tag/get-count` | GET | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/tag/get-list` | GET | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/tag/replace-fbcc-user-tag` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/tag/replace-fbcc-user-tag-single` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `fbcc/tag/update` | POST | 标签 | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `sys/application/application/get-third-application-tag-list` | GET | 标签 | spa | — |

### 1.7 代理（43）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `fbcc/proxy-product/agreement-accepted` | GET | 代理 | spa | — |
| `fbcc/proxy-product/check-agreement` | GET | 代理 | spa | — |
| `fbcc/proxy-product/check-product-status` | GET | 代理 | spa | — |
| `fbcc/proxy-product/get-lowest-prices-by-types` | GET | 代理 | spa | — |
| `fbcc/proxy-product/get-product-list` | GET | 代理 | spa | — |
| `fbcc/proxy-product/get-proxy-suggest` | GET | 代理 | spa | — |
| `fbcc/proxy-product/get-rotating-product-list` | GET | 代理 | spa | — |
| `fbcc/proxy-rotating/get-traffic-info` | GET | 代理 | spa | — |
| `fbcc/proxy-rotating/get-traffic-usage-by-month` | GET | 代理 | spa | — |
| `fbcc/proxy/add` | POST | 代理 | spa | — |
| `fbcc/proxy/batch-get-proxy-status` | POST | 代理 | spa | — |
| `fbcc/proxy/check-auto-renew` | POST | 代理 | spa | — |
| `fbcc/proxy/company-proxy-config` | GET | 代理 | spa | — |
| `fbcc/proxy/del-v2` | POST | 代理 | spa | — |
| `fbcc/proxy/excel-update-async` | POST | 代理 | spa | — |
| `fbcc/proxy/get-adspower-auto-country-city` | GET | 代理 | spa | 新建环境（代理国家城市联动） |
| `fbcc/proxy/get-banner` | GET | 代理 | spa | — |
| `fbcc/proxy/get-custom-column` | GET | 代理 | spa | — |
| `fbcc/proxy/get-integrated-proxy-list` | GET | 代理 | spa | — |
| `fbcc/proxy/get-ipfoxy-auto-country-city` | GET | 代理 | spa | — |
| `fbcc/proxy/get-ipidea-country-city` | GET | 代理 | spa | — |
| `fbcc/proxy/get-list-by-filter` | GET | 代理 | spa | 新建环境（代理下拉） |
| `fbcc/proxy/get-list-by-renew` | GET | 代理 | spa | — |
| `fbcc/proxy/get-mf-token` | GET | 代理 | spa | — |
| `fbcc/proxy/get-other-proxy-list` | GET | 代理 | spa | — |
| `fbcc/proxy/get-proxy-count` | POST | 代理 | spa | 环境列表（代理计数） |
| `fbcc/proxy/get-proxy-ip-info` | GET | 代理 | spa | — |
| `fbcc/proxy/get-proxy-list` | POST | 代理 | spa | 环境列表（代理列/代理下拉） |
| `fbcc/proxy/get-rand-proxy-v2` | POST | 代理 | spa | 新建环境（随机代理） |
| `fbcc/proxy/get-source-count` | POST | 代理 | spa | — |
| `fbcc/proxy/handle-export` | POST | 代理 | spa | — |
| `fbcc/proxy/proxy-used-and-limit` | GET | 代理 | spa | — |
| `fbcc/proxy/set-auto-renew` | POST | 代理 | spa | — |
| `fbcc/proxy/set-company-proxy-config` | POST | 代理 | spa | — |
| `fbcc/proxy/sync-mf-data` | POST | 代理 | spa | — |
| `fbcc/proxy/update` | POST | 代理 | spa | — |
| `fbcc/proxy/update-custom-column` | POST | 代理 | spa | — |
| `fbcc/proxy/update-proxy-ip` | POST | 代理 | spa | — |
| `fbcc/proxy/update-proxy-setting` | POST | 代理 | spa | — |
| `sys/config/ip/get-ip` | GET | 代理 | spa | — |
| `sys/config/ip/get-real-stock-ip` | GET* | 代理 | main | — |
| `sys/config/ip/get-visitor-ip` | GET | 代理 | spa+main | — |
| `sys/sponsored/sponsored/get-proxy-sponsored` | GET | 代理 | spa | — |

### 1.8 内核（9）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `client/browser/company-apply-white-domain` | POST* | 内核 | main | — |
| `client/browser/get-browser-version` | GET* | 内核 | main | — |
| `client/browser/get-white-list` | GET* | 内核 | main | — |
| `client/fbcc-user-v2/update-kernel` | POST* | 内核 | main | 打开环境（改写到 mix/browser/update-profile-kernel） |
| `client/sys-client-version/get-version` | GET* | 内核 | main | — |
| `client/sys-client-version/release` | GET | 内核 | spa | — |
| `client/sys-version/list` | GET | 内核 | spa+main | 环境列表/新建环境（内核版本下拉） |
| `mix/browser/update-profile-kernel` | POST* | 内核 | main | — |
| `rpav2/js-version/lastest` | GET* | 内核 | main | — |

### 1.9 钱包（19）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `payment/pay/bind-auto-payment` | POST | 钱包 | spa | — |
| `payment/pay/default-coupon` | GET | 钱包 | spa | — |
| `payment/pay/get-check-auto-payment` | POST | 钱包 | spa | — |
| `payment/pay/get-info-by-pay-way` | POST* | 钱包 | spa | — |
| `payment/pay/get-info-by-pay-way-v2` | POST | 钱包 | spa | — |
| `payment/pay/get-power-deduct-config` | POST* | 钱包 | spa | — |
| `payment/pay/get-wallet-config` | GET | 钱包 | spa | — |
| `payment/pay/pay-rate-by-pay-way` | POST | 钱包 | spa | — |
| `payment/pay/pay-suggest` | POST | 钱包 | spa | — |
| `payment/pay/power-exchange` | POST* | 钱包 | spa | — |
| `payment/pay/purchase-by-pay-way` | POST* | 钱包 | spa | — |
| `payment/pay/purchase-by-pay-way-v2` | POST | 钱包 | spa | — |
| `payment/pay/recharge` | POST | 钱包 | registry | — |
| `payment/pay/save-auto-deduct` | POST | 钱包 | spa | — |
| `payment/pay/sort-auto-deduct` | POST | 钱包 | spa | — |
| `payment/pay/unbind-auto-payment` | POST | 钱包 | spa | — |
| `payment/redeem-code/check` | POST | 钱包 | spa | — |
| `payment/redeem-code/exchange` | POST | 钱包 | spa | — |
| `payment/redeem-code/exchange-package` | POST | 钱包 | registry | — |

### 1.10 通知（12）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `sys/banner/banner/get-banner` | GET | 通知 | spa | 页面启动（布局 banner 位） |
| `sys/banner/notice/add-feature-guide-record` | POST | 通知 | spa | — |
| `sys/banner/notice/complete-software-notice` | POST | 通知 | spa | — |
| `sys/banner/notice/get-notice-info` | GET | 通知 | spa | 页面启动（版本公告弹窗） |
| `sys/banner/notice/get-top-tips` | GET | 通知 | spa | 页面启动（布局顶部提示 refreshTopTips asInitial） |
| `sys/banner/notice/notice-close` | POST | 通知 | spa | — |
| `sys/banner/premium/get-premium` | GET | 通知 | spa | 页面启动（导航会员标记） |
| `sys/msg/website-msg/del` | POST | 通知 | spa | — |
| `sys/msg/website-msg/get-content` | GET | 通知 | spa | — |
| `sys/msg/website-msg/get-count` | GET | 通知 | spa | 页面启动（站内信红点） |
| `sys/msg/website-msg/get-list` | GET | 通知 | spa | — |
| `sys/msg/website-msg/read` | POST | 通知 | spa | — |

### 1.11 AI（4）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `sys/ai/ai-credit/get-credit-info` | GET | AI | spa [_05b8c] | 「aiAssistantWindow（`/aiAssistant`）」页内直调 |
| `sys/ai/ai-credit/get-credit-ledger` | GET | AI | spa [_05b8c] | 「aiAssistantWindow（`/aiAssistant`）」页内直调 |
| `sys/ai/ai-credit/get-credit-product-list` | GET | AI | spa [_05b8c] | 「aiAssistantWindow（`/aiAssistant`）」页内直调 |
| `sys/ai/ai-credit/receive-free-credit` | POST | AI | spa [_05b8c] | 「aiAssistantWindow（`/aiAssistant`）」页内直调 |

### 1.12 RPA（34）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `rpav2/batch/create-batch` | POST | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/batch/delete-batch` | POST | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/batch/get-batch-list` | GET | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/batch/update-batch` | POST | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/once/template-conversion` | GET | RPA | spa | — |
| `rpav2/oss/get-sts-credentials` | POST | RPA | spa | — |
| `rpav2/process/copy-process` | POST | RPA | spa | — |
| `rpav2/process/create-process` | POST | RPA | spa | — |
| `rpav2/process/delete-process` | POST | RPA | spa | — |
| `rpav2/process/get-process-list` | GET | RPA | spa | — |
| `rpav2/process/get-process-list-count` | GET | RPA | spa | — |
| `rpav2/process/get-template-subscription-info` | GET | RPA | spa | — |
| `rpav2/process/move-process` | POST | RPA | spa | — |
| `rpav2/process/top-process` | POST | RPA | spa | — |
| `rpav2/process/update-process` | POST | RPA | spa | — |
| `rpav2/process/update-process-editable-fields` | POST | RPA | spa | — |
| `rpav2/share/create-share` | POST | RPA | spa | — |
| `rpav2/share/receive-share` | POST | RPA | spa | — |
| `rpav2/task/add-task-runtime` | POST | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/task/create-task` | POST | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/task/delete-task` | POST | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/task/delete-task-runtime` | POST | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/task/get-task-detail` | GET | RPA | spa+main [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/task/get-task-list` | GET | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/task/get-task-list-count` | GET | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/task/get-task-runtime-list` | GET | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/task/get-task-runtime-list-count` | GET | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/task/update-task` | POST | RPA | spa [_73acd] | 「browserList（`/browserList`）」页内直调 |
| `rpav2/template/agreement-accepted` | POST | RPA | spa | — |
| `rpav2/template/category-list` | GET | RPA | spa [_bc598] | 「processV2Marketplace（`/rpa/marketplace`）」页内直调 |
| `rpav2/template/template-count` | GET | RPA | spa [_bc598] | 「processV2Marketplace（`/rpa/marketplace`）」页内直调 |
| `rpav2/template/template-info` | GET | RPA | spa [_bc598] | 「processV2Marketplace（`/rpa/marketplace`）」页内直调 |
| `rpav2/template/template-list` | GET | RPA | spa [_bc598] | 「processV2Marketplace（`/rpa/marketplace`）」页内直调 |
| `rpav2/template/use-num` | GET | RPA | spa [_bc598] | 「processV2Marketplace（`/rpa/marketplace`）」页内直调 |

### 1.13 同步（4）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `mix/browser/company-document/{param}` | POST* | 同步 | main | — |
| `mix/browser/profile-document/{param}` | POST* | 同步 | main | — |
| `mix/browser/report-closed` | POST* | 同步 | main | 关闭环境（上报关闭） |
| `mix/browser/sync-profile-browser-data` | POST* | 同步 | main | — |

### 1.14 其他（42）

| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |
| --- | --- | --- | --- | --- |
| `client/oss-sts/get-upload-config` | GET* | 其他 | main | — |
| `client/shell-config/get` | GET* | 其他 | main | 启动前（桌面端 shell 配置/限流） |
| `client/upload/get-upload-config` | GET* | 其他 | main | — |
| `client/upload/log` | POST* | 其他 | main | — |
| `fbcc/material/del-bm-address` | GET | 其他 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/material/del-page-post` | POST | 其他 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/material/get-bm-address-list` | GET | 其他 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/material/get-data-by-type` | GET | 其他 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/material/get-page-post-count` | GET | 其他 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/material/get-page-post-list` | GET | 其他 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/material/import` | POST | 其他 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/material/save` | POST | 其他 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `fbcc/material/save-page-post` | POST | 其他 | spa [_ed0da] | 「fbccPrice/fbccMaterial（`/fbcc/price`）」页内直调 |
| `sys/application/application/add-cate` | POST | 其他 | spa | — |
| `sys/application/application/cate-count` | GET | 其他 | spa | — |
| `sys/application/application/cate-list` | GET | 其他 | spa+main | — |
| `sys/application/application/del-application` | POST | 其他 | spa | — |
| `sys/application/application/del-application-official` | POST | 其他 | spa | — |
| `sys/application/application/del-cate` | POST | 其他 | spa | — |
| `sys/application/application/edit-application-setting` | POST | 其他 | spa | — |
| `sys/application/application/edit-cate` | POST | 其他 | spa | — |
| `sys/application/application/get-third-application-list` | GET | 其他 | spa | — |
| `sys/application/application/get-third-count` | GET | 其他 | spa | — |
| `sys/application/application/get-user-application-list` | GET | 其他 | spa | — |
| `sys/application/application/update-application-config` | POST | 其他 | spa | — |
| `sys/application/application/update-application-config-official` | POST | 其他 | spa | — |
| `sys/application/application/upload-custom-application` | POST | 其他 | spa | — |
| `sys/application/application/upload-custom-application-official` | POST | 其他 | spa | — |
| `sys/application/application/upload-google-application` | POST | 其他 | spa | — |
| `sys/application/application/upload-google-application-official` | POST | 其他 | spa | — |
| `sys/application/application/upload-third-application` | POST | 其他 | spa | — |
| `sys/config/fe/config` | GET | 其他 | spa+main | 启动前（前端配置拉取，desktop 主进程） |
| `sys/config/global-val/country-list` | GET | 其他 | spa | 新建环境（国家/地区下拉） |
| `sys/config/global-val/get-local-api-limit` | GET | 其他 | main | 本地 API 限流配置 |
| `sys/config/global-val/get-val` | GET | 其他 | spa+main | 页面启动（路由守卫首帧，config/getGlobalVal 批量取配置） |
| `sys/config/register-chat/get-chat-type-config` | GET | 其他 | spa | — |
| `sys/tools/file/sts-credentials` | POST | 其他 | spa | — |
| `sys/tools/file/upload` | POST | 其他 | spa | — |
| `sys/tools/image/ico` | POST* | 其他 | main | — |
| `sys/tools/image/upload` | POST | 其他 | spa | — |
| `sys/tools/ua/parse` | POST | 其他 | spa | — |
| `sys/tools/video/upload` | POST | 其他 | spa | — |

## 2. 页面启动必备

### 2.1 已在主 chunk 中确认的启动链（登录态进入 SPA）

路由守卫里的实际顺序（`config/getGlobalVal` → `user/profile/getUserInfo`，后者 `Promise.all` 里带一份全局配置）：

| # | 接口 | 方法 | 触发点 | 消费的关键字段 | 返回空/异常时的后果 |
| ---: | --- | --- | --- | --- | --- |
| 1 | `sys/config/global-val/get-val` | GET | 路由守卫首帧（`config/getGlobalVal`，一次性批量取 key） | `data.list` —— 以配置名为键的对象（如 `POWER_DEDUCT_RATE`、`LANGUAGE_LIST`、`PROXY_WHITE_LIST`、`SEARCH_NOT_LIKE`） | 不崩。helper 里 `if (i && key.includes(','))` 有保护，取不到就当空配置 |
| 2 | `sys/user/profile/get-login-info-v2` | POST | 路由守卫，等它返回后才放行路由 | `data.auth_list`（权限点数组）、`data.package`、`data.account_num`、`data.role_id`、`data.company_id`、`data.real_company_id`、`data.user_name`、`data.fee`、`data.expired_user_num`、`data.user_num`、`data.package_user_num`、`data.is_month_balance`、`data.login_token` | **崩**。`i.data.auth_list.includes(...)` 对 `undefined` 直接 TypeError，守卫 reject 后跳登录/desert 页 |
| 3 | `sys/user/profile/switch-line-get-token` | GET | 桌面端专用（`yl()` 为真时），紧跟在 getGlobalVal 之后 | `data`（新 token，写回本地存储） | 不崩。调用点 `.catch(()=>{})` 吞掉 |

### 2.2 首屏布局位（可空，不阻塞渲染）

以下接口在布局/导航层触发。**逐条标注了兜底写法**：写了兜底的就是 `{code:0,data:{}}` 也只会让对应位置不显示；标「无兜底」的见第 3 节。

| 接口 | 方法 | 触发点 | 消费字段 | 兜底写法 |
| --- | --- | --- | --- | --- |
| `sys/banner/notice/get-top-tips` | GET | 布局顶部提示条（`refreshTopTips({asInitial:true})`） | `data.tip_banners.high/middle/low` | 有：归一化函数对非对象返回默认 `{tip_banners:{...}}` |
| `sys/banner/notice/get-notice-info` | GET | 版本公告（带 `version`、`lang`） | `data`（公告内容） | 部分：调用点 `silent:true`，失败不弹错 |
| `sys/banner/banner/get-banner` | GET | 底部广告位（`BOTTOM_BANNER`） | `data`（数组） | 有：`t.data && t.data.data && t.data.data.length && ...` |
| `sys/banner/premium/get-premium` | GET | 导航会员标记 | `data` | 未知：仅标记位，未展开消费点 |
| `sys/team/team/get-list` | GET | 团队切换器（`page`/`page_size`） | `data.list` | 未知：下拉空列表 |
| `sys/msg/website-msg/get-count` | GET | 站内信红点（`get_all`） | `data`（计数） | 未知：角标不显示 |
| `sys/company/company/get-company-config` | GET | 公司级配置（`getCompanyOpenFbConfig`） | `data.list` 里的 `application_center` / `browser_security_lock` / `timezone_geolocation` | **无兜底**，解构 `undefined` 会抛错 |
| `sys/user/user/preferences` | GET | 界面/表格偏好 | `data` | 未知：回落默认值 |
| `sys/user/profile/get-profile` | GET | 个人资料 | `data` | 未知：空态 |
| `sys/user/profile/get-package-info` | GET | 套餐/额度卡片 | `data`（套餐明细） | 未知：卡片空态 |

### 2.3 环境列表首屏（部分确认）

已定位到列表页 chunk：`/browserList` → `_73acd.DsF6ALh7.js`。该 chunk **直接**调的是标签/回收站/自定义列这一组：`fbcc/tag/*`、`fbcc/proxy-tag/*`、`fbcc/user/get-user-del-list`、`fbcc/user/recovery-user`、`sys/user/profile/get-user-custom-column` —— 这些属于已确认。

但主列表请求 `fbcc/user/get-user-list` 的字面量在主 chunk 的公共 API 模块里（列表页只 import 函数），所以下面这部分仍是**按调用参数形态 + store action 结构推断**：

| 接口 | 方法 | 推断依据 | 最小可用返回 |
| --- | --- | --- | --- |
| `fbcc/user/get-user-list` | GET/POST | POST 版入参 `{fields, page, page_size, search?, batch_id?, user_sort?, ids?}`（`fields` 为逗号串）；GET 版只用 `{ids, fields}` 批量取 | `{code:0,data:{list:[],...}}`；消费点写的是 `if (e.data.data.list && e.data.data.list.length)`，缺 `list` 不崩但列表空 |
| `fbcc/user/get-user-count` | POST | 入参为筛选条件（`search`/`batch_id`/`user_sort`/`ipchecker`/`ids`/`acc_id`），无分页 | `{code:0,data:{...}}`，缺字段只影响数字 |
| `fbcc/user/get-user-extra-list` | POST | 入参 `{fbcc_ids}`，列表补齐额外列 | `{code:0,data:{list:[]}}` |
| `fbcc/batch/get-batch-list` | GET | 左侧分组树 | `{code:0,data:{list:[]}}` |
| `fbcc/batch/get-user-batch-count` | GET | 分组节点计数 | `{code:0,data:{...}}` |
| `fbcc/proxy/get-proxy-list` | POST | 代理列/代理下拉（分页） | `{code:0,data:{list:[]}}` |
| `fbcc/proxy/get-proxy-count` | POST | 代理计数 | `{code:0,data:{...}}` |
| `sys/user/profile/list-column-quick` | GET | 自定义列配置 | `{code:0,data:{...}}` |
| `client/sys-version/list` | GET | 内核版本下拉（`{version, system}` 入参） | `{code:0,data:{list:[]}}` |

## 3. 通用回退（`{code:0,data:{}}` 能不能扛住）

判断依据是**消费点代码的写法**（有没有 `?.`、`|| []`、`if (list && list.length)`、直接解构、直接取下标），不是运行时实测。三档结论如下。

### 3.1 可以返回 `{code:0,data:{}}`（只读、展示性）

空对象 = 该模块不显示，页面其余部分正常：

- **有明确兜底（已看到写法）**：`sys/banner/notice/get-top-tips`（归一化回落默认 `tip_banners`）、`sys/banner/banner/get-banner`（`t.data && t.data.data && t.data.data.length && ...`）、`sys/banner/notice/get-notice-info`（`silent:true` 静默）、`fbcc/user/get-user-list`（`if (list && list.length)`）、`client/sms/get-phone-area-list`（直接赋值 `data.data`）。
- **同形态的展示位（按写法推断）**：`sys/banner/premium/get-premium`、`sys/msg/website-msg/get-count`、`sys/sponsored/sponsored/get-proxy-sponsored`、`sys/company/company/get-usage-stats(-real-time)`、`fbcc/proxy/get-banner`、`fbcc/proxy/proxy-used-and-limit` —— 角标/推荐位/用量条，缺数据只是不显示。
- **下拉候选（空数组即可）**：`sys/config/global-val/country-list`、`fbcc/proxy/get-adspower-auto-country-city`、`fbcc/proxy/get-ipfoxy-auto-country-city`、`fbcc/proxy/get-ipidea-country-city`、`fbcc/user/ua-version-list-v2`、`fbcc/user/webgl-unmasked-vendor-list-v2`、`sys/team/team/get-list`。
- **卡片/资料位（空态）**：`sys/user/profile/get-package-info`、`sys/user/profile/get-profile`、`sys/user/user/preferences`。

### 3.2 必须有真数据结构（否则抛错或白屏）

| 接口 | 硬依赖的读法（代码原文） | 最低可用返回 | 证据强度 |
| --- | --- | --- | --- |
| `sys/user/profile/get-login-info-v2` | `i.data.auth_list.includes("STAFF_VERSION")`，随后连读 `package`/`account_num`/`role_id`/`company_id` 等 20+ 字段 | `data` 含 `auth_list: []`、`package`、`account_num`、`role_id`、`company_id` | 直接读到 |
| `sys/company/company/get-company-config` | `const {application_center, browser_security_lock, timezone_geolocation} = a.data.data.list` | `data.list` 必须是对象（可为 `{}`，不能 `undefined`） | 直接读到 |
| `sys/config/global-val/get-val` | 通用 helper 有保护，但业务点会直接 `e.data.data.list.POWER_DEDUCT_RATE` / `.POWER_USE_LIMIT_MONEY` 取键 | `data.list` 至少是 `{}` | 直接读到 |

### 3.3 列表类：必须是 `{list: [], page, page_size}` 形状

列表页按 `data.list` 渲染、按 `page`/`page_size`（或 `total`/`count`）算分页。**`data:{}` 通常不崩，但表现为「加载完成但永远空、翻页器消失」**，比报错更难查：

- 环境：`fbcc/user/get-user-list`、`fbcc/user/get-user-extra-list`、`fbcc/user/get-user-share-log-list`
- 分组：`fbcc/batch/get-batch-list`、`fbcc/batch/get-user-batch-list`、`fbcc/batch/get-batch-fbcc-user-info`、`fbcc/batch/get-auth-user-list`
- 代理：`fbcc/proxy/get-proxy-list`、`fbcc/proxy/get-list-by-filter`、`fbcc/proxy/get-integrated-proxy-list`、`fbcc/proxy/get-other-proxy-list`、`fbcc/proxy/get-list-by-renew`
- 其他：`sys/msg/website-msg/get-list`、`sys/application/application/get-user-application-list`、`rpav2/process/get-process-list`、`fbcc/download/export-task-active`、`fbcc/user/import-task-active`

### 3.4 一个额外约束

响应拦截器把 `code !== 0` 一律 `Promise.reject`，并对 `4025 / 1001 / 4006 / 4008 / 4504` 直接清 token 跳登录。所以**返回 `{code:0,data:{}}` 永远比返回错误码安全**：错误码会触发全局弹窗甚至登出，空对象最多是空态。

## 4. 附：客户端路径 → 服务端路径改写表

`main.min.js` 里有一张映射表：桌面端用「客户端语义名」调用，实际发出去前被改写成 `mix/browser/*`。排查抓包时**看到的是右边**，所以两边都要认：

| 客户端调用路径 | 实际服务端路径 |
| --- | --- |
| `client/log/open-monitor` | `mix/browser/open-monitor` |
| `fbcc/action-log/log` | `mix/browser/action-log` |
| `fbcc/user/update-rand-finger` | `mix/browser/update-profile-rand-finger` |
| `fbcc/user/update-user-info` | `mix/browser/update-profile-last-open-fb-time` |
| `fbcc/user/get-user-open-info` | `mix/browser/get-profile-opening-users` |
| `fbcc/local-api/get-user-open-info` | `mix/browser/get-profile-opening-users` |
| `client/ip/log-ip` | `mix/browser/log-ip` |
| `client/fbcc-user/update` | `mix/browser/sync-profile-browser-data` |
| `client/fbcc-user-v2/update` | `mix/browser/sync-profile-browser-data` |
| `client/fbcc-user-extend/update` | `mix/browser/sync-profile-browser-data` |
| `client/fbcc-user-v2/latest-ip-update` | `mix/browser/update-profile-latest-ip` |
| `client/fbcc-user-v2/update-kernel` | `mix/browser/update-profile-kernel` |
| `client/fbcc-user-extend/update-action-data` | `mix/browser/report-closed` |

这张表只对走 open-service/gray 通道的公司生效（`isOpenServiceGrayCompany`：公司白名单 `company_id_white_list` 或 `company_id_greater_than`），非灰度公司仍打客户端原路径。

## 5. 附：提取方法与可信度

- **调用点判定**：只认 `url: "<prefix>/..."`、`url: "<模板前缀><prefix>/..."`、`.get("<模板前缀><prefix>/...")` 三种形态。裸字符串（路由表 `path:`、错误码白名单、i18n key）全部排除，避免把 `/fbcc/material`、`/fbcc/price` 这类**页面路由**误当接口。
- **方法判定**：优先取同一对象字面量内的 `method:`（含 `method:"POST"` 与 `method:"post"` 两种写法）；其次取 `main.min.js` 里 `.get.call(this, T.NAME)` / `.post.call(this, T.NAME)` 的常量映射；再次取 registry 表（`{key,scene,method,path,module}`，17 条）。
- **补充来源**：`_fa53b` 里有两个明文接口白名单数组（加密名单、货币化名单），只出现在数组里、没找到调用点的 25 条以 `*` 标注方法推断值。
- **页面归属**：从主 chunk 的路由表抽出 36 个 chunk、50 条路由的 `component:()=>import("./_xxxx.js")` 映射（如 `/browserList` → `_73acd`、`/permission` → `_4b65c`、`/editBrowser` → `_719b5`），凡是接口字面量落在某页面 chunk 里的，就直接标成「某页内直调」；仍留在主 chunk 的公共 API 模块里的，只能按参数形态推断。
- **已知缺口**：① 仍有接口通过变量/常量间接传入 `url:`，纯正则会漏；② `_bundles.DKYMu7nB.js` 是纯 vendor（0 条）；③ 未做运行时抓包交叉验证。
- **复现**：`extract_api3.py`（抓调用点）→ `build_inventory.py`（合并去重+定方法）→ `gen_map_part1.py` / `gen_md.py`（分类出表）。

