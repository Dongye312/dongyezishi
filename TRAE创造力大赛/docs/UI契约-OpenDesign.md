# 同站走 · OpenDesign UI 实现契约

| 契约属性 | 内容 |
| --- | --- |
| 契约版本 | v1.1 |
| 生效日期 | 2026-12-01 |
| 设计来源 | OpenDesign 原型归档：[`docs/design/opendesign-prototype/index.html`](./design/opendesign-prototype/index.html) + [`DELIVERY.md`](./design/opendesign-prototype/DELIVERY.md)（原始项目 `44b0435c-9dd4-45c4-acbb-5d19d8e3a4c6`） |
| 代码基线 | [`apps/web/src/styles/design.css`](../apps/web/src/styles/design.css)、[`apps/web/src/components`](../apps/web/src/components)、[`apps/web/src/pages`](../apps/web/src/pages) |
| 设计意图文档 | [OpenDesign-UI设计文档.md](./OpenDesign-UI设计文档.md) |
| 优先级 | **UI 呈现与交互外观：本契约 + 原型 > 其他文档**；业务规则与权限：需求/技术文档 > 本契约 |

> 本文件是"这份设计稿必须被执行"的唯一依据。任何新增页面、组件、样式改动，编码前必须先读本文件；未按本契约实现的 UI 视为未完成。

---

## 0. 强制约束（不可协商）

1. **视觉唯一来源**：`apps/web/src/styles/design.css`。它由 OpenDesign 原型的 `<style>` 原样抽取而来，末尾仅允许存在标注 `React 适配层` 的少量适配规则。禁止改写既有令牌值与既有类语义。
2. **禁止另起设计系统**：不得引入 Tailwind 之外的 UI 库、图标库、CSS-in-JS、组件库（Ant Design、MUI、shadcn 等），不得新增自定义色板、圆角体系、阴影体系或字体。
3. **禁止绕过契约类名**：新页面/新组件必须复用本文件第 5 节的类名与 DOM 结构；Tailwind 仅用于契约类名之外的局部间距/布局微调，不得覆盖颜色、字号、边框、圆角。
4. **禁止只改一处**：设计变更必须同时更新「原型 → design.css → 页面实现 → 本契约」，缺一不可。
5. **每次 UI 改动必须验收**：`pnpm --filter @sameplace/web run typecheck`、`run build`，并在 360 / 390 / 430px 宽度下走查主流程（第 8 节清单）。

---

## 1. 设计令牌

### 1.1 颜色（禁止新增）

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--ink-950` | `#14263d` | 主文字、标题 |
| `--ink-700` | `#43566b` | 正文、次要说明 |
| `--ink-500` | `#607282` | 辅助信息、占位符 |
| `--blue-800` | `#17385c` | 主操作、masthead、选中态 |
| `--blue-100` | `#e7edf3` | 提示带、浅底、自己的气泡 |
| `--paper-100` | `#f5f3ec` | 应用底色 |
| `--paper-0` | `#fffdf8` | 卡片、面板 |
| `--line-300` | `#c7d0d7` | 边框、分隔线 |
| `--signal-red` | `#a83a2e` | 危险动作、未读点、眉题 |
| `--success` | `#1e6b52` | 已加入、已通过 |
| `--warning` | `#946313` | 待处理、还差 N 人 |
| `--error` | `#b42318` | 错误、时间冲突 |
| 页面外围底色 | `#e9edf0` | `:root` background（桌面留白） |

### 1.2 间距 / 圆角 / 字号

- 间距只允许：`4 / 8 / 12 / 16 / 24 / 32px`（`--space-1` … `--space-8`）。
- 圆角：控件 `10px`（`--radius-control`），卡片 `12px`（`--radius-card`）；标签 `4px`；底部面板顶部 `16px`。
- 字体：`"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`；数字使用 tabular-nums。
- 关键字号：页面标题 26/34、详情时间 34/40、凭证时间 25/31、正文 14/22、辅助 11–13。
- 触控目标 ≥ `44×44px`；输入框字号 ≥ `16px`（避免 iOS 缩放）。

### 1.3 布局基线

- 应用壳 `.app`：`width: min(100%, 430px)` 居中，`background: var(--paper-100)`，桌面带 `0 0 36px rgb(20 38 61 / 8%)` 阴影。
- 主画板 390×844；最低 360px，最高验证 430px。
- 底部导航 `64px + env(safe-area-inset-bottom)`，固定且 **M01–M11 全页面常驻**。
- masthead 最小高度 `88px`，蓝底白字。

---

## 2. 页面壳与导航

| 结构 | 类名 | 规则 |
| --- | --- | --- |
| 应用壳 | `.app` | 单页最多一个，页面内容置于其中 |
| 大厅页 | `.page.hall-page` | 顶部 masthead + 可滚动 `.hall-scroll` |
| 详情页 | `.page.detail-page` | 顶部 `.inner-topbar` + `.detail-scroll` + 固定 `.detail-dock` |
| 二级页 | `.page.route-page` | 顶部 `.inner-topbar` + `.route-content` |
| 品牌头 | `.masthead` / `.wordmark` / `.masthead-sub` / `.campus-mark` | 仅大厅使用；文案固定「同站走」「同校同行 · 自行叫车」，右侧显示当前用户的校区（未登录显示「校园同行」） |
| 示例提示 | `.demo-note` | 蓝底浅色提示带；未登录时显示，登录后隐藏 |
| 底部导航 | `.bottom-nav.global-bottom-nav` / `.nav-item` / `.nav-badge` | 4 项固定顺序：同行大厅 `/`、发布 `/trips/new`、消息 `/messages`、我的 `/me`；当前项 `aria-current="page"`；未读用 `.nav-badge`，>9 显示 `9+` |
| 二级页头 | `.inner-topbar` / `.topbar-button` / `.topbar-title` | 左返回、中标题、右动作；标题居中 |

- 当前使用 `HashRouter`（离线单文件可双击运行），URL 形如 `#/trips/new`；**路径语义仍与下表一致**。
- 任何导航点击都必须更新 URL、页面内容、选中态与浏览器历史；重复点击当前项只回到顶部。

---

## 3. 路由 → 页面 → 实现状态

| 路由 | 页面 | 组件 | 状态 |
| --- | --- | --- | --- |
| `/` | M01 同行大厅 | `HomePage` | ✅ 已实现 |
| `/trips/:id` | M02 行程详情 | `TripDetailPage` | ✅ 已实现（申请面板为底部弹层） |
| `/trips/:id`（申请弹层） | M03 申请加入 | `TripDetailPage` + `BottomSheet` | ✅ 已实现 |
| `/trips/new` | M04 发布计划 | `NewTripPage` | ✅ 已实现 |
| `/trips/:id/requests` | M05 申请审批 | `RequestsPage` | ✅ 已实现 |
| `/trips/:id/chat` | M06 行程群 | `ChatPage` | ✅ 已实现 |
| `/login` | M07 登录与注册 | `LoginPage` | ✅ 已实现 |
| `/messages` | M08 消息中心 | `MessagesPage` | ✅ 已实现 |
| `/me` | M09 我的 | `MePage` | ✅ 已实现 |
| `/help` | M10 帮助与安全 | `HelpPage` | ✅ 已实现 |
| `/admin` | M11 管理后台 | `AdminPage` | ✅ 已实现（本地示例数据） |

---

## 4. 组件契约

### 4.1 行程凭证（列表与“我的”复用）

- 根：`a.credential`（整卡可点，进入 `/trips/:id`）。
- 必含结构：`.credential-top`（`.credential-meta` + `.status-tag`）→ `.time-window`（`11:00—11:30`）→ `.trip-route`（集合点 → 目的地）→ `.trip-facts`（最晚到达 / 行李 / 发起人）。
- 非紧凑模式追加 `.credential-rule` + `.seat-caption` + 席位轨道。
- 紧凑模式（`.my-trip .credential`）不显示席位条。
- 序号格式：`同行计划 01`。

### 4.2 席位轨道

- `.seat-rail` > 若干 `.seat-unit`（`.seat-node` + `.seat-link`）。
- 发起人 `.seat-node.owner`（蓝底）、成员 `.seat-node.member`（绿底）、空位 `.seat-node.open`（虚线 + `+`）。
- 数量 = 总人数；不得用进度条替代。

### 4.3 状态标签

- `.status-tag.warning`：`还差 N 人`；`.status-tag.success`：`已满员 / 已通过`；`.status-tag.error`：`已取消`；`.status-tag.muted`：`已过期 / 已完成`。
- 标签文案由状态推导，禁止页面内硬编码颜色。

### 4.4 详情页

- 顶部状态行 `.detail-statusline`（状态 + 日期）→ `.detail-time` → `.arrive-note` → `.timeband`。
- 分区固定顺序：`集合与路线`（`.route-block` + `.meetup-note`）→ `同行席位`（`.detail-seat-wrap` + `.seat-person-labels` + `.members`）→ `出行信息`（`.fact-grid` 三格）→ `计划发起人`（`.organizer`）→ `平台服务范围`（`.boundary-note`）。
- 底部 `.detail-dock` 固定于导航上方，含主操作 + `.dock-hint`；发起人显示「管理申请 / 编辑计划」，成员显示「进入行程群」，等待中显示「等待发起人确认 / 撤回申请」。

### 4.5 二级页内容

- 页首说明统一 `.route-lead`；分区 `.route-section` + `.route-heading`。
- 列表行 `.plain-list` > `.plain-row`（`.plain-row-main/.plain-row-title/.plain-row-copy/.plain-row-meta`）。
- 次要文字按钮 `.inline-action`，危险操作 `.inline-action.danger`。
- 分段筛选 `.segmented` > `.segment[aria-pressed]`，计数用 `.tab-count`。

### 4.6 表单

- 分区 `.form-section`，标题内序号 `.form-step`；字段 `.form-field` + `label` + 控件 + `.form-help`；错误 `.field-error`。
- 发布页固定 5 段：`1 路线 / 2 时间 / 3 同行条件 / 4 说明 / 5 确认发布`；顶部 `.publish-progress` + `.publish-progress-track/.publish-progress-fill`。
- 提交区吸附：`.publish-submit-wrap`（发布）、`.chat-compose`（群聊）。
- 地点建议 `.suggestions`，仅辅助输入，不限制自由输入。

### 4.7 提示、空态与弹层

- 提示块 `.notice-block`，语义变体 `.warning / .success / .error`。
- 空态 `.empty-state`（大厅）或 `.empty-route`（二级页），必须含标题、说明、下一步按钮。
- 底部弹层 `.sheet-backdrop` + `.route-dialog` + `.dialog-inner/.dialog-header/.dialog-scroll`，圆角 16px 仅顶部，结束于导航上方。

### 4.8 消息 / 我的 / 群聊

- 消息：`.message-summary` + `.segmented` + 分组 `.message-group-label` + `.message-list` > `.message-item`（`.status-icon`、`.message-item-title/copy/meta`、`.unread-dot`）。
- 我的：`.profile-band`（`.profile-initial` + `.member-name` + `.profile-meta` + `.status-tag`）→ `.my-overview` 两格 → `.my-trip-list` > `.my-trip` + `.my-trip-actions` → `.setting-heading` + `.setting-list` > `.setting-row`。
- 群聊：`.chat-credential` → `.ride-status` → `.notice-block` → `.chat-thread`（`.chat-date/.chat-system/.chat-message.mine/.chat-sender`）→ `.chat-compose`。
- **不得展示同行码、车牌、GPS、手机号**。

---

## 5. 文案与产品边界

- 统一词汇：同行大厅、同行计划、同行者、发起人、申请、集合点、学校、校区。
- 必须出现的边界说明：详情页、发布页、帮助页、群聊页各至少一处，文案以 `.boundary-note` / `.notice-block` 原文为准。
- 禁止文案：实名认证、司机、派单、代叫车、平台定价、平台收款、实时定位、车牌、手机号、微信。
- 校园身份由用户注册时填写所在学校与校区，不做正式学籍实名认证。

---

## 6. 状态矩阵（必须实现）

| 场景 | 必须呈现 |
| --- | --- |
| 大厅无结果 | `.empty-state` + 「发布我的计划」+「清除筛选」 |
| 详情已满员 / 停止招募 | 主按钮禁用并说明原因，提供返回大厅或查看其他计划 |
| 申请时间冲突 | `.notice-block.error` + 冲突行程摘要 + 查看已有行程 |
| 并发满员 | 「就在刚才，这趟同行已满员。」 |
| 非发起人访问审批 / 非成员访问群聊 | `.notice-block` + 返回按钮，不泄露成员信息 |
| 发布未登录 | 保留草稿 + 登录入口 + 明确提示 |
| 消息空分类 | `.empty-route` + 去同行大厅 |

---

## 7. 实现差异备案（允许，不得扩大）

- 路由使用 `HashRouter`，以支持 `dist/index.html` 直接双击打开；路径语义不变。
- 登录页提供「发起人 / 同行者 / 管理员」三个本地示例入口；均为虚构身份，不请求真实短信或账号。
- 管理员后台数据、举报处理与地点建议开关均为页面内本地状态，刷新后恢复初始示例。
- 群聊中「集合卡 · 叫车进度」由发起人手动标记、服务端同步，不连接任何叫车服务。
- 大厅顶部 `demo-note` 扩展为 API 连接状态提示带：显示实际探测到的端点数量与契约缺口数，点击打开 `BottomSheet` 展示端点探测结果与结构性差异；复用既有 `demo-note` / `plain-list` / `status-tag` / `BottomSheet` 类名，未新增颜色、圆角或字体。该提示带登录后仍显示，因为它描述 API 状态而非示例身份。
- 登录页使用手机号 + 密码注册/登录，注册时填写学校与校区，按契约路径请求 `/auth/register`、`/auth/login`、`/demo/session`；错误直接展示服务端提示，不静默伪装成功。

---

## 8. 验收清单（每次 UI 改动逐项确认）

- [ ] 复用本契约类名，未新增颜色/圆角/字体/UI 库。
- [ ] 360 / 390 / 430px 宽度下无横向滚动、无遮挡。
- [ ] 底部导航常驻，选中态与 URL 一致，未读徽标联动。
- [ ] 固定/吸附操作区不被导航或安全区遮挡。
- [ ] 所有输入框字号 ≥16px，触控目标 ≥44px。
- [ ] 空态、错误态、权限态、满员态均已实现。
- [ ] 边界说明与禁止文案检查通过。
- [ ] `pnpm --filter @sameplace/web run typecheck` 与 `run build` 通过。

---

## 9. 变更流程

1. 先在 OpenDesign 原型中修改并导出新画板/交互。
2. 同步更新 `design.css`（仅追加或按原型替换，不改令牌语义）。
3. 按第 4 节更新页面/组件实现。
4. 更新本契约的版本号、差异备案与验收记录。
5. 附 360/390/430px 截图作为验收证据。

> 未走完以上流程的视觉改动，不得合入。