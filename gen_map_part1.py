#!/usr/bin/env python3
"""Generate API-MAP.md from the extracted inventory."""
import json, re, collections

inv = json.load(open("/tmp/inventory.json"))
extra_pairs = json.load(open("/tmp/extra.json")) if False else []

# ---------- normalize ----------
def fix(p):
    p = re.sub(r'(?<!/)\$\{[^}]*\}$', '', p)      # trailing ${o} query suffix
    p = re.sub(r'(?<!/)\{param\}$', '', p)        # same, after earlier normalization
    p = re.sub(r'\?.*$', '', p)
    return p.rstrip('/')

merged = collections.defaultdict(lambda: {"methods": set(), "files": set()})
for p, v in inv.items():
    q = fix(p)
    if q in ("mix/browser/company-document", "mix/browser/profile-document"):
        q = q + "/{param}"
    merged[q]["methods"] |= set(v["methods"])
    merged[q]["files"] |= set(v["files"])

# whitelist-only endpoints (real paths referenced in crypto/currency lists)
EXTRA = {
 "client/fbcc-user-v2/latest-ip-update": ("POST", "main"),
 "client/log/data-log": ("POST", "main"),
 "fbcc/user/fe-export-user-list": ("POST", "main"),
 "mix/browser/company-document": ("POST", "main"),
 "mix/browser/log-ip": ("POST", "main"),
 "mix/browser/profile-document": ("POST", "main"),
 "mix/browser/report-closed": ("POST", "main"),
 "mix/browser/sync-profile-browser-data": ("POST", "main"),
 "mix/browser/update-profile-kernel": ("POST", "main"),
 "mix/browser/update-profile-latest-ip": ("POST", "main"),
 "payment/pay/get-info-by-pay-way": ("POST", "spa"),
 "payment/pay/get-power-deduct-config": ("POST", "spa"),
 "payment/pay/power-exchange": ("POST", "spa"),
 "payment/pay/purchase-by-pay-way": ("POST", "spa"),
 "rpav2/task/get-task-detail": ("GET", "main"),
 "sys/admin/admin-change/result": ("GET", "spa"),
 "sys/admin/admin-change/send-email-code": ("POST", "spa"),
 "sys/admin/admin-change/send-phone-code": ("POST", "spa"),
 "sys/admin/admin-change/submit": ("POST", "spa"),
 "sys/admin/admin-change/submit-old-id-card": ("POST", "spa"),
 "sys/admin/admin-change/upload": ("POST", "spa"),
 "sys/admin/role/add-user-v2": ("POST", "spa"),
 "sys/admin/role/add-user-v3": ("POST", "spa"),
 "sys/admin/role/create-user-by-invite": ("POST", "spa"),
 "sys/admin/role/create-user-by-invite-v2": ("POST", "spa"),
 "sys/admin/role/destroy-sys-user-v2": ("POST", "spa"),
 "sys/admin/role/reset-invite": ("POST", "spa"),
 "sys/admin/role/reset-password-v2": ("POST", "spa"),
 "sys/admin/role/update-batch": ("POST", "spa"),
 "sys/admin/role/update-batch-v2": ("POST", "spa"),
 "sys/admin/role/update-user-role-v2": ("POST", "spa"),
 "sys/admin/role/update-user-v2": ("POST", "spa"),
 "sys/admin/role/update-user-v3": ("POST", "spa"),
 "sys/ai/ai-credit/get-credit-product-list": ("GET", "spa"),
 "sys/company/company/free-trial-package-info": ("POST", "spa"),
 "sys/company/company/free-trial-package-info-eight": ("POST", "spa"),
 "sys/company/order/count": ("GET", "spa"),
 "sys/company/order/details": ("GET", "spa"),
 "sys/tools/image/ico": ("POST", "main"),
 "sys/user/device/get-member-all": ("POST", "spa"),
 "sys/user/device/revoke-member": ("POST", "spa"),
 "sys/user/kyc/reset-verify": ("POST", "spa"),
 "sys/user/passport/send-val-code-phone": ("POST", "spa"),
 "sys/user/passport/record-source": ("POST", "spa"),
}
for p, (m, src) in EXTRA.items():
    e = merged[p]
    if not e["methods"]:
        e["methods"].add(m + "*")
    e["files"].add({"main": "main.min.js", "spa": "_fa53b.CCxTGix7.js"}[src])

# document endpoints take a name segment
for old in ("mix/browser/company-document", "mix/browser/profile-document"):
    if old in merged:
        v = merged.pop(old)
        merged[old + "/{param}"]["methods"] |= v["methods"]
        merged[old + "/{param}"]["files"] |= v["files"]

# ---------- area classification ----------
def area(p):
    if p.startswith(("sys/user/passport/", "sys/user/id-card/", "sys/user/kyc/",
                     "sys/safety/", "sys/admin/admin-change/", "sys/user/device/",
                     "sys/config/page-verify/", "sys/user/duo-plus/", "sys/user/api/")):
        return "鉴权"
    if p.startswith(("sys/user/profile/", "sys/user/user/", "sys/user/info/",
                     "sys/user/partner-share/", "sys/user/notice/", "sys/team/",
                     "sys/admin/role/", "sys/admin/user-opt-log/")):
        return "用户"
    if p.startswith(("sys/company/", "sys/admin/company/")):
        return "公司"
    if p.startswith("fbcc/batch/"):
        return "分组"
    if p.startswith(("fbcc/tag/", "fbcc/proxy-tag/")) or ("tag" in p and p.startswith(("fbcc/", "client/", "sys/"))):
        return "标签"
    if p.startswith(("fbcc/proxy", "sys/sponsored/", "sys/config/ip/", "fbcc/proxy-product",
                     "fbcc/proxy-rotating")):
        return "代理"
    if p.startswith(("client/sys-version", "client/sys-client-version", "client/browser/",
                     "rpav2/js-version")) or p.endswith(("update-kernel", "update-profile-kernel")):
        return "内核"
    if p.startswith(("payment/", "sys/company/order/", "sys/company/invoice/")):
        return "钱包"
    if p.startswith(("sys/banner/", "sys/msg/")):
        return "通知"
    if p.startswith("sys/ai/"):
        return "AI"
    if p.startswith("rpav2/"):
        return "RPA"
    if p.startswith("sys/application/"):
        return "其他"
    if p.startswith("mix/browser/") and any(k in p for k in ("sync", "document", "report-closed")):
        return "同步"
    if p.startswith(("mix/browser/", "fbcc/user/", "fbcc/local-api/", "fbcc/local-browser/",
                     "fbcc/number/", "fbcc/tab/", "fbcc/action-log/", "fbcc/download/",
                     "fbcc/task/", "fbcc/login-log/", "fbcc/openfb-log/",
                     "client/fbcc-user", "client/log/", "client/record-data/", "client/ip/",
                     "client/sms/")):
        return "环境"
    return "其他"

AREA_ORDER = ["鉴权", "用户", "公司", "环境", "分组", "标签", "代理", "内核", "钱包", "通知",
              "AI", "RPA", "同步", "其他"]

# ---------- call timing (only where the code supports it) ----------
TIMING = {
 "sys/config/global-val/get-val": "页面启动（路由守卫首帧，config/getGlobalVal 批量取配置）",
 "sys/user/profile/get-login-info-v2": "页面启动（路由守卫，拿身份/套餐后放行）",
 "sys/user/profile/switch-line-get-token": "页面启动（仅桌面端，切换线路换 token）",
 "sys/banner/notice/get-top-tips": "页面启动（布局顶部提示 refreshTopTips asInitial）",
 "sys/user/profile/get-package-info": "页面启动（套餐/额度卡片）",
 "sys/team/team/get-list": "页面启动（团队切换器）",
 "sys/team/team/get-count": "页面启动（团队切换器）",
 "sys/banner/banner/get-banner": "页面启动（布局 banner 位）",
 "sys/banner/notice/get-notice-info": "页面启动（版本公告弹窗）",
 "sys/banner/premium/get-premium": "页面启动（导航会员标记）",
 "sys/msg/website-msg/get-count": "页面启动（站内信红点）",
 "sys/company/company/get-company-config": "页面启动后（公司级配置，被 getCompanyOpenFbConfig 解构）",
 "sys/user/user/preferences": "页面启动（表格/界面偏好）",
 "sys/user/profile/get-profile": "页面启动（个人资料）",
 "sys/user/profile/list-column-quick": "环境列表（自定义列）",
 "fbcc/user/get-user-list": "环境列表（分页拉取）",
 "fbcc/user/get-user-count": "环境列表（计数徽标）",
 "fbcc/user/get-user-extra-list": "环境列表（额外字段补齐）",
 "fbcc/user/get-user-share-log-count": "环境列表（共享角标）",
 "fbcc/batch/get-batch-list": "环境列表（左侧分组树）",
 "fbcc/batch/get-user-batch-count": "环境列表（分组计数）",
 "fbcc/batch/get-batch-fbcc-user-info": "环境列表（分组详情）",
 "fbcc/batch/get-user-batch-list": "环境列表（分组内环境）",
 "fbcc/proxy/get-proxy-list": "环境列表（代理列/代理下拉）",
 "fbcc/proxy/get-proxy-count": "环境列表（代理计数）",
 "client/sys-version/list": "环境列表/新建环境（内核版本下拉）",
 "fbcc/user/random-fingerprint-v2": "新建环境（随机指纹）",
 "fbcc/user/rand-get-user-agent-v2": "新建环境（随机 UA）",
 "fbcc/user/ua-version-list-v2": "新建环境（UA 版本候选）",
 "fbcc/user/webgl-unmasked-vendor-list-v2": "新建环境（WebGL 候选）",
 "fbcc/proxy/get-rand-proxy-v2": "新建环境（随机代理）",
 "fbcc/proxy/get-list-by-filter": "新建环境（代理下拉）",
 "sys/config/global-val/country-list": "新建环境（国家/地区下拉）",
 "fbcc/proxy/get-adspower-auto-country-city": "新建环境（代理国家城市联动）",
 "fbcc/user/create-user": "新建环境（提交）",
 "mix/browser/get-profile-detail": "打开环境（读取启动配置）",
 "mix/browser/get-profile-opening-users": "打开环境（占用检查）",
 "mix/browser/open-monitor": "打开环境（启动过程埋点）",
 "mix/browser/abort-open": "打开环境（取消/失败中止）",
 "mix/browser/action-log": "打开环境（操作日志）",
 "mix/browser/update-profile-last-open-fb-time": "打开环境（回写最近打开时间）",
 "mix/browser/update-profile-rand-finger": "打开环境（随机指纹回写）",
 "fbcc/user/get-user-open-info": "打开环境（启动参数聚合）",
 "fbcc/user/get-open-user-list": "打开环境（批量取待启动环境）",
 "fbcc/user/get-open-app-list": "打开环境（启动时同步应用）",
 "mix/browser/report-closed": "关闭环境（上报关闭）",
 "client/log/open-monitor": "打开/关闭环境（客户端埋点）",
 "client/fbcc-user-v2/update": "打开/关闭环境（改写到 mix/browser/sync-profile-browser-data）",
 "client/fbcc-user/update": "打开/关闭环境（改写到 mix/browser/sync-profile-browser-data）",
 "client/fbcc-user-extend/update": "打开/关闭环境（改写到 mix/browser/sync-profile-browser-data）",
 "client/fbcc-user-v2/update-kernel": "打开环境（改写到 mix/browser/update-profile-kernel）",
 "client/fbcc-user-extend/update-action-data": "关闭环境上报（改写到 mix/browser/report-closed）",
 "client/ip/log-ip": "出口 IP 上报（改写到 mix/browser/log-ip）",
 "client/fbcc-user-v2/latest-ip-update": "打开环境（改写到 mix/browser/update-profile-latest-ip）",
 "mix/browser/update-profile-latest-ip": "打开环境（最新 IP 回写）",
 "client/fbcc-user-v2/tag-update": "环境标签变更",
 "fbcc/user/update-user-info": "编辑环境（保存）",
 "fbcc/user/update-user-batch": "环境列表（批量改分组）",
 "fbcc/user/batch-del-v2": "环境列表（批量删除）",
 "fbcc/user/import-user": "环境列表（批量导入）",
 "fbcc/user/export-user-list": "环境列表（导出）",
 "fbcc/download/export-task-active": "环境列表（导出任务轮询）",
 "fbcc/user/import-task-active": "环境列表（导入任务轮询）",
 "sys/user/profile/logout": "退出登录",
 "sys/user/passport/login-v3": "登录页（提交登录）",
 "sys/user/passport/send-validate-code-v2": "登录页（发验证码）",
 "sys/user/passport/check-need-verify-v2": "登录页（判断二次验证）",
 "sys/config/fe/config": "启动前（前端配置拉取，desktop 主进程）",
 "client/shell-config/get": "启动前（桌面端 shell 配置/限流）",
 "sys/config/global-val/get-local-api-limit": "本地 API 限流配置",
}

# ---------- render ----------
ROUTES = json.load(open("/tmp/routes.json"))
CHUNK_PAGE = {}
for ch, rs in ROUTES.items():
    names = [r[1] for r in rs]
    paths = [r[0] for r in rs]
    short = ch.split(".")[0]
    CHUNK_PAGE[short] = "%s（`%s`）" % ("/".join(names[:2]), paths[0])


def timing(p, files):
    if p in TIMING:
        return TIMING[p]
    pages = []
    for f in files:
        if f.startswith("_") and f != "_fa53b.CCxTGix7.js":
            short = f.split(".")[0]
            if short in CHUNK_PAGE and CHUNK_PAGE[short] not in pages:
                pages.append(CHUNK_PAGE[short])
    if pages:
        return "「%s」页内直调" % "、".join(pages[:2])
    return ""


def src(files):
    out = set()
    chunk_extra = []
    for f in files:
        if f in ("_fa53b.CCxTGix7.js", "_fa53b"):
            out.add("spa")
        elif f in ("main.min.js", "main.min"):
            out.add("main")
        elif f == "registry":
            out.add("registry")
        elif f.startswith("_"):
            out.add("spa")
            chunk_extra.append(f.split(".")[0])
        else:
            out.add(f)
    order = ["spa", "main", "registry"]
    base = [x for x in order if x in out] + sorted(out - set(order))
    txt = "+".join(base)
    if chunk_extra:
        txt += " [%s]" % ",".join(sorted(chunk_extra)[:3])
    return txt


def norm_methods(ms):
    """Keep explicit verbs; drop inferred ones when at least one verb is explicit."""
    explicit = sorted({m.rstrip("*") for m in ms if not m.endswith("*")})
    if explicit:
        return explicit
    return sorted({m.rstrip("*") + "*" for m in ms})

rows = collections.defaultdict(list)
for p, v in merged.items():
    a = area(p)
    ms = norm_methods(sorted(v["methods"])) or ["GET/POST 未知"]
    meth = "/".join(ms)
    rows[a].append((p, meth, src(v["files"]), timing(p, v["files"])))

# sanity: everything classified
total = sum(len(v) for v in rows.values())
