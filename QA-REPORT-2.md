# AdsPower Premium 功能实测报告（第 2 轮）

日期：2026-11-19 ｜ 方式：CDP 驱动真实界面 + 本地服务日志 + 进程表 + Playwright

## 通过（有证据）

| 功能 | 证据 |
|---|---|
| 页面渲染 ×11 | 逐页跳转无错误弹窗；分组页/RPA 页已截图目视确认 |
| 新建环境（界面） | 列表 +1；store 内 84 字段、指纹 42 项、代理 no_proxy |
| 打开环境（界面） | 日志 `browser pid=<pid>`，进程存在 |
| 打开环境（接口） | `/ads/open` → `code:0, ws=ws://...` |
| Playwright 接管 | connectOverCDP 成功，导航 example.com 标题正确 |
| 关闭环境（界面可用按钮） | 进程 3→0，`getOpenStatus.opened` 清空 |
| 关闭环境（接口） | `/ads/close`、`/ads/closeall` 成功，进程归零 |
| 改名（接口） | `/ads/update?name=` → store 立即更新 |
| 删除（接口） | `/ads/delete` → store 记录移除 |
| 新建分组（落库） | 修复 `b is not defined` 后 `create-batch ok`，store.groups 有记录 |

## 未通过

| 功能 | 现状 |
|---|---|
| 分组列表显示 | 接口返回 1 条、页面「总数 1」，表格仍显示「暂无数据」——行字段没对上 |
| 编辑环境（界面入口） | 铅笔点击/双击名称/直连 edit 路由都进不去表单 |
| 删除环境（界面） | 行没有可勾选复选框，工具栏删除按钮点不亮 |

## 本轮修掉的真实 bug

1. `handleApi` 里 `const st` 被重复赋值 → TypeError 被吞，请求静默落到真服务器
2. 分组分支变量名写错（`b` vs `body`）→ 分支必抛错
3. 关闭环境点到 disabled 按钮（测试脚本问题）
4. 新建档案缺 `user_proxy_config` → 本机服务套默认 922S5 代理，启动失败

## 结论

核心链路（建 → 开 → 接管 → 关）已通；**分组列表显示、编辑入口、删除入口三项仍未打通**。
