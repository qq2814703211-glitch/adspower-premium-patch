#!/usr/bin/env python3
"""Render API-MAP.md."""
exec(open("gen_map_part1.py").read())

AREA_DESC = {
 "鉴权": "登录/注册/改密/二次验证/设备与实名，路由守卫与登录页依赖",
 "用户": "账号资料、偏好、团队、子账号角色",
 "公司": "公司配置、套餐、用量、注销、发票",
 "环境": "环境（profile）增删改查、导入导出、启动参数与运行态回写",
 "分组": "环境分组（batch）树与批量归档",
 "标签": "环境标签（tag）",
 "代理": "代理资源、代理产品、代理流量、出口 IP 探测",
 "内核": "浏览器内核/客户端版本与白名单",
 "钱包": "支付、充值、优惠券、自动扣款、兑换码",
 "通知": "站内公告、banner、站内信",
 "AI": "AI 额度/积分商品",
 "RPA": "RPA 流程、模板、分享、OSS",
 "同步": "环境文档/运行数据同步、关闭上报",
 "其他": "配置中心、应用中心、上传工具、埋点日志",
}

out = []
w = out.append

w("# AdsPower 前端接口清单（静态提取）\n")
w("> 从 AdsPower 桌面端前端 bundle 静态提取的 `api-global.adspower.net` 接口清单。")
w("> 生成方式：正则扫描 + 对象字面量归属分析（见文末「提取方法与可信度」），**未发起任何网络请求**。\n")
w("| 项 | 值 |")
w("| --- | --- |")
w("| 覆盖 host | `api-global.adspower.net`（代码中的 `baseUrl.adsPowerNewGlobal`；同一常量表还含 `api.adspower.net` / `api.adspower.com` / `api-vn.adspower.net` 等区域 host，路径相同） |")
w("| 唯一路径 | %d 条 |" % total)
w("| 来源文件 | `spa/static/js/` 下全部 203 个 chunk（24MB，含主 chunk `_fa53b` 与按路由映射的页面 chunk）、`app_extracted/dist/static/lib/main.min.js`（Electron 主进程/本地 API，8.8MB）、`_bundles.DKYMu7nB.js`（纯 vendor，0 条）、`spa_index.js`（启动壳，0 条） |")
w("| 未纳入 | 本地接口 `/api/*`（`http://127.0.0.1:<port>/api/...`，如 `openBrowserV3`、`checkKernelUninstall`）、第三方 host（`logger.adspower.net`、`ip-scan.adspower.net`、`w3.adspower.net`） |")
w("")

w("## 0. 口径\n")
w("- **路径**：代码里普遍写成不带前导 `/` 的相对路径（`fbcc/user/get-user-list`），个别带 `/`；本表统一去掉前导 `/`。")
w("- **方法**：`GET`/`POST` 为调用点显式声明的 `method:`（或 registry 表声明）；带 `*` 的表示从函数名/同义路径推断，未见显式 `method`。")
w("- **去重**：`?e=1`（加密开关）、`?_local_api=adspower`（走本地代理）等查询串已剥离后合并；`${...}` 模板段归一为 `{param}`。")
w("- **调用时机**：只有能从调用点上下文判断时才填，其余留 `—`。页面级组件多为懒加载 chunk（本次未下载），因此「环境列表/新建环境」类时机属于**结构推断**，不是运行时观测。")
w("- **`user/...` 前缀**：bundle 里 `user/passport/handleLogin`、`user/setAccountNum` 这类 camelCase 名字是 Vuex 命名空间里的 action/mutation，**不是 HTTP 路径**，已全部剔除；真正的登录接口是 `sys/user/passport/*`。\n")

w("## 1. 接口总表（按功能区域）\n")
w("区域顺序：鉴权 → 用户 → 公司 → 环境 → 分组 → 标签 → 代理 → 内核 → 钱包 → 通知 → AI → RPA → 同步 → 其他。\n")
w("| 区域 | 条数 | 说明 |")
w("| --- | ---: | --- |")
for a in AREA_ORDER:
    w("| %s | %d | %s |" % (a, len(rows[a]), AREA_DESC[a]))
w("")

for idx, a in enumerate(AREA_ORDER, 1):
    w("### 1.%d %s（%d）\n" % (idx, a, len(rows[a])))
    w("| 路径 | 方法 | 功能区域 | 出现在哪个文件 | 调用时机 |")
    w("| --- | --- | --- | --- | --- |")
    for p, m, f, t in sorted(rows[a], key=lambda x: x[0]):
        w("| `%s` | %s | %s | %s | %s |" % (p, m, a, f, t or "—"))
    w("")

w("## 2. 页面启动必备\n")
w("### 2.1 已在主 chunk 中确认的启动链（登录态进入 SPA）\n")
w("路由守卫里的实际顺序（`config/getGlobalVal` → `user/profile/getUserInfo`，后者 `Promise.all` 里带一份全局配置）：\n")
w("| # | 接口 | 方法 | 触发点 | 消费的关键字段 | 返回空/异常时的后果 |")
w("| ---: | --- | --- | --- | --- | --- |")
boot = [
 ("1", "sys/config/global-val/get-val", "GET", "路由守卫首帧（`config/getGlobalVal`，一次性批量取 key）",
  "`data.list` —— 以配置名为键的对象（如 `POWER_DEDUCT_RATE`、`LANGUAGE_LIST`、`PROXY_WHITE_LIST`、`SEARCH_NOT_LIKE`）",
  "不崩。helper 里 `if (i && key.includes(','))` 有保护，取不到就当空配置"),
 ("2", "sys/user/profile/get-login-info-v2", "POST", "路由守卫，等它返回后才放行路由",
  "`data.auth_list`（权限点数组）、`data.package`、`data.account_num`、`data.role_id`、`data.company_id`、`data.real_company_id`、`data.user_name`、`data.fee`、`data.expired_user_num`、`data.user_num`、`data.package_user_num`、`data.is_month_balance`、`data.login_token`",
  "**崩**。`i.data.auth_list.includes(...)` 对 `undefined` 直接 TypeError，守卫 reject 后跳登录/desert 页"),
 ("3", "sys/user/profile/switch-line-get-token", "GET", "桌面端专用（`yl()` 为真时），紧跟在 getGlobalVal 之后",
  "`data`（新 token，写回本地存储）", "不崩。调用点 `.catch(()=>{})` 吞掉"),
]
for r in boot:
    w("| %s | `%s` | %s | %s | %s | %s |" % r)
w("")

w("### 2.2 首屏布局位（可空，不阻塞渲染）\n")
w("以下接口在布局/导航层触发。**逐条标注了兜底写法**：写了兜底的就是 `{code:0,data:{}}` 也只会让对应位置不显示；标「无兜底」的见第 3 节。\n")
w("| 接口 | 方法 | 触发点 | 消费字段 | 兜底写法 |")
w("| --- | --- | --- | --- | --- |")
layout = [
 ("sys/banner/notice/get-top-tips", "GET", "布局顶部提示条（`refreshTopTips({asInitial:true})`）", "`data.tip_banners.high/middle/low`", "有：归一化函数对非对象返回默认 `{tip_banners:{...}}`"),
 ("sys/banner/notice/get-notice-info", "GET", "版本公告（带 `version`、`lang`）", "`data`（公告内容）", "部分：调用点 `silent:true`，失败不弹错"),
 ("sys/banner/banner/get-banner", "GET", "底部广告位（`BOTTOM_BANNER`）", "`data`（数组）", "有：`t.data && t.data.data && t.data.data.length && ...`"),
 ("sys/banner/premium/get-premium", "GET", "导航会员标记", "`data`", "未知：仅标记位，未展开消费点"),
 ("sys/team/team/get-list", "GET", "团队切换器（`page`/`page_size`）", "`data.list`", "未知：下拉空列表"),
 ("sys/msg/website-msg/get-count", "GET", "站内信红点（`get_all`）", "`data`（计数）", "未知：角标不显示"),
 ("sys/company/company/get-company-config", "GET", "公司级配置（`getCompanyOpenFbConfig`）", "`data.list` 里的 `application_center` / `browser_security_lock` / `timezone_geolocation`", "**无兜底**，解构 `undefined` 会抛错"),
 ("sys/user/user/preferences", "GET", "界面/表格偏好", "`data`", "未知：回落默认值"),
 ("sys/user/profile/get-profile", "GET", "个人资料", "`data`", "未知：空态"),
 ("sys/user/profile/get-package-info", "GET", "套餐/额度卡片", "`data`（套餐明细）", "未知：卡片空态"),
]
for r in layout:
    w("| `%s` | %s | %s | %s | %s |" % r)
w("")

w("### 2.3 环境列表首屏（部分确认）\n")
w("已定位到列表页 chunk：`/browserList` → `_73acd.DsF6ALh7.js`。该 chunk **直接**调的是标签/回收站/自定义列这一组：`fbcc/tag/*`、`fbcc/proxy-tag/*`、`fbcc/user/get-user-del-list`、`fbcc/user/recovery-user`、`sys/user/profile/get-user-custom-column` —— 这些属于已确认。\n")
w("但主列表请求 `fbcc/user/get-user-list` 的字面量在主 chunk 的公共 API 模块里（列表页只 import 函数），所以下面这部分仍是**按调用参数形态 + store action 结构推断**：\n")
w("| 接口 | 方法 | 推断依据 | 最小可用返回 |")
w("| --- | --- | --- | --- |")
lst = [
 ("fbcc/user/get-user-list", "GET/POST", "POST 版入参 `{fields, page, page_size, search?, batch_id?, user_sort?, ids?}`（`fields` 为逗号串）；GET 版只用 `{ids, fields}` 批量取", "`{code:0,data:{list:[],...}}`；消费点写的是 `if (e.data.data.list && e.data.data.list.length)`，缺 `list` 不崩但列表空"),
 ("fbcc/user/get-user-count", "POST", "入参为筛选条件（`search`/`batch_id`/`user_sort`/`ipchecker`/`ids`/`acc_id`），无分页", "`{code:0,data:{...}}`，缺字段只影响数字"),
 ("fbcc/user/get-user-extra-list", "POST", "入参 `{fbcc_ids}`，列表补齐额外列", "`{code:0,data:{list:[]}}`"),
 ("fbcc/batch/get-batch-list", "GET", "左侧分组树", "`{code:0,data:{list:[]}}`"),
 ("fbcc/batch/get-user-batch-count", "GET", "分组节点计数", "`{code:0,data:{...}}`"),
 ("fbcc/proxy/get-proxy-list", "POST", "代理列/代理下拉（分页）", "`{code:0,data:{list:[]}}`"),
 ("fbcc/proxy/get-proxy-count", "POST", "代理计数", "`{code:0,data:{...}}`"),
 ("sys/user/profile/list-column-quick", "GET", "自定义列配置", "`{code:0,data:{...}}`"),
 ("client/sys-version/list", "GET", "内核版本下拉（`{version, system}` 入参）", "`{code:0,data:{list:[]}}`"),
]
for r in lst:
    w("| `%s` | %s | %s | %s |" % r)
w("")

w("## 3. 通用回退（`{code:0,data:{}}` 能不能扛住）\n")
w("判断依据是**消费点代码的写法**（有没有 `?.`、`|| []`、`if (list && list.length)`、直接解构、直接取下标），不是运行时实测。三档结论如下。\n")
w("### 3.1 可以返回 `{code:0,data:{}}`（只读、展示性）\n")
w("空对象 = 该模块不显示，页面其余部分正常：\n")
w("- **有明确兜底（已看到写法）**：`sys/banner/notice/get-top-tips`（归一化回落默认 `tip_banners`）、`sys/banner/banner/get-banner`（`t.data && t.data.data && t.data.data.length && ...`）、`sys/banner/notice/get-notice-info`（`silent:true` 静默）、`fbcc/user/get-user-list`（`if (list && list.length)`）、`client/sms/get-phone-area-list`（直接赋值 `data.data`）。")
w("- **同形态的展示位（按写法推断）**：`sys/banner/premium/get-premium`、`sys/msg/website-msg/get-count`、`sys/sponsored/sponsored/get-proxy-sponsored`、`sys/company/company/get-usage-stats(-real-time)`、`fbcc/proxy/get-banner`、`fbcc/proxy/proxy-used-and-limit` —— 角标/推荐位/用量条，缺数据只是不显示。")
w("- **下拉候选（空数组即可）**：`sys/config/global-val/country-list`、`fbcc/proxy/get-adspower-auto-country-city`、`fbcc/proxy/get-ipfoxy-auto-country-city`、`fbcc/proxy/get-ipidea-country-city`、`fbcc/user/ua-version-list-v2`、`fbcc/user/webgl-unmasked-vendor-list-v2`、`sys/team/team/get-list`。")
w("- **卡片/资料位（空态）**：`sys/user/profile/get-package-info`、`sys/user/profile/get-profile`、`sys/user/user/preferences`。")
w("")
w("### 3.2 必须有真数据结构（否则抛错或白屏）\n")
w("| 接口 | 硬依赖的读法（代码原文） | 最低可用返回 | 证据强度 |")
w("| --- | --- | --- | --- |")
hard = [
 ("sys/user/profile/get-login-info-v2", "`i.data.auth_list.includes(\"STAFF_VERSION\")`，随后连读 `package`/`account_num`/`role_id`/`company_id` 等 20+ 字段", "`data` 含 `auth_list: []`、`package`、`account_num`、`role_id`、`company_id`", "直接读到"),
 ("sys/company/company/get-company-config", "`const {application_center, browser_security_lock, timezone_geolocation} = a.data.data.list`", "`data.list` 必须是对象（可为 `{}`，不能 `undefined`）", "直接读到"),
 ("sys/config/global-val/get-val", "通用 helper 有保护，但业务点会直接 `e.data.data.list.POWER_DEDUCT_RATE` / `.POWER_USE_LIMIT_MONEY` 取键", "`data.list` 至少是 `{}`", "直接读到"),
]
for r in hard:
    w("| `%s` | %s | %s | %s |" % r)
w("")
w("### 3.3 列表类：必须是 `{list: [], page, page_size}` 形状\n")
w("列表页按 `data.list` 渲染、按 `page`/`page_size`（或 `total`/`count`）算分页。**`data:{}` 通常不崩，但表现为「加载完成但永远空、翻页器消失」**，比报错更难查：\n")
w("- 环境：`fbcc/user/get-user-list`、`fbcc/user/get-user-extra-list`、`fbcc/user/get-user-share-log-list`")
w("- 分组：`fbcc/batch/get-batch-list`、`fbcc/batch/get-user-batch-list`、`fbcc/batch/get-batch-fbcc-user-info`、`fbcc/batch/get-auth-user-list`")
w("- 代理：`fbcc/proxy/get-proxy-list`、`fbcc/proxy/get-list-by-filter`、`fbcc/proxy/get-integrated-proxy-list`、`fbcc/proxy/get-other-proxy-list`、`fbcc/proxy/get-list-by-renew`")
w("- 其他：`sys/msg/website-msg/get-list`、`sys/application/application/get-user-application-list`、`rpav2/process/get-process-list`、`fbcc/download/export-task-active`、`fbcc/user/import-task-active`")
w("")
w("### 3.4 一个额外约束\n")
w("响应拦截器把 `code !== 0` 一律 `Promise.reject`，并对 `4025 / 1001 / 4006 / 4008 / 4504` 直接清 token 跳登录。所以**返回 `{code:0,data:{}}` 永远比返回错误码安全**：错误码会触发全局弹窗甚至登出，空对象最多是空态。\n")

w("## 4. 附：客户端路径 → 服务端路径改写表\n")
w("`main.min.js` 里有一张映射表：桌面端用「客户端语义名」调用，实际发出去前被改写成 `mix/browser/*`。排查抓包时**看到的是右边**，所以两边都要认：\n")
w("| 客户端调用路径 | 实际服务端路径 |")
w("| --- | --- |")
rew = [
 ("client/log/open-monitor", "mix/browser/open-monitor"),
 ("fbcc/action-log/log", "mix/browser/action-log"),
 ("fbcc/user/update-rand-finger", "mix/browser/update-profile-rand-finger"),
 ("fbcc/user/update-user-info", "mix/browser/update-profile-last-open-fb-time"),
 ("fbcc/user/get-user-open-info", "mix/browser/get-profile-opening-users"),
 ("fbcc/local-api/get-user-open-info", "mix/browser/get-profile-opening-users"),
 ("client/ip/log-ip", "mix/browser/log-ip"),
 ("client/fbcc-user/update", "mix/browser/sync-profile-browser-data"),
 ("client/fbcc-user-v2/update", "mix/browser/sync-profile-browser-data"),
 ("client/fbcc-user-extend/update", "mix/browser/sync-profile-browser-data"),
 ("client/fbcc-user-v2/latest-ip-update", "mix/browser/update-profile-latest-ip"),
 ("client/fbcc-user-v2/update-kernel", "mix/browser/update-profile-kernel"),
 ("client/fbcc-user-extend/update-action-data", "mix/browser/report-closed"),
]
for a, b in rew:
    w("| `%s` | `%s` |" % (a, b))
w("")
w("这张表只对走 open-service/gray 通道的公司生效（`isOpenServiceGrayCompany`：公司白名单 `company_id_white_list` 或 `company_id_greater_than`），非灰度公司仍打客户端原路径。\n")

w("## 5. 附：提取方法与可信度\n")
w("- **调用点判定**：只认 `url: \"<prefix>/...\"`、`url: \"<模板前缀><prefix>/...\"`、`.get(\"<模板前缀><prefix>/...\")` 三种形态。裸字符串（路由表 `path:`、错误码白名单、i18n key）全部排除，避免把 `/fbcc/material`、`/fbcc/price` 这类**页面路由**误当接口。")
w("- **方法判定**：优先取同一对象字面量内的 `method:`（含 `method:\"POST\"` 与 `method:\"post\"` 两种写法）；其次取 `main.min.js` 里 `.get.call(this, T.NAME)` / `.post.call(this, T.NAME)` 的常量映射；再次取 registry 表（`{key,scene,method,path,module}`，17 条）。")
w("- **补充来源**：`_fa53b` 里有两个明文接口白名单数组（加密名单、货币化名单），只出现在数组里、没找到调用点的 25 条以 `*` 标注方法推断值。")
w("- **页面归属**：从主 chunk 的路由表抽出 36 个 chunk、50 条路由的 `component:()=>import(\"./_xxxx.js\")` 映射（如 `/browserList` → `_73acd`、`/permission` → `_4b65c`、`/editBrowser` → `_719b5`），凡是接口字面量落在某页面 chunk 里的，就直接标成「某页内直调」；仍留在主 chunk 的公共 API 模块里的，只能按参数形态推断。")
w("- **已知缺口**：① 仍有接口通过变量/常量间接传入 `url:`，纯正则会漏；② `_bundles.DKYMu7nB.js` 是纯 vendor（0 条）；③ 未做运行时抓包交叉验证。")
w("- **复现**：`extract_api3.py`（抓调用点）→ `build_inventory.py`（合并去重+定方法）→ `gen_map_part1.py` / `gen_md.py`（分类出表）。\n")

open("API-MAP.md", "w").write("\n".join(out) + "\n")
print("wrote API-MAP.md, lines:", len("\n".join(out).splitlines()), "rows:", total)
