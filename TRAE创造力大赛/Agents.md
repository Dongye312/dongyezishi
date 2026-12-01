# Agents.md — 同站走项目 AI 协作指南

> **编码前必读**:请先完整阅读 `docs/` 目录下的核心文档,本文件是速查手册而非完整需求副本:
> - `docs/校园同行拼车平台需求文档.md`(v1.5) — 功能需求、业务规则、API 契约、验收场景
> - `docs/校园同行拼车平台技术设计文档.md`(v1.3) — 架构、数据模型、并发事务、部署方案
> - `docs/OpenDesign-UI设计文档.md`(v1.5) — 移动端 Web 组件、页面路由、视觉令牌
> - `docs/UI契约-OpenDesign.md`(**强制**) — OpenDesign 原型落地契约:设计令牌、类名、页面结构、验收清单
>
> 所有实现以 docs/ 下文档为唯一真实来源。**UI 呈现与交互外观以 `docs/UI契约-OpenDesign.md` + OpenDesign 原型为最高优先级**,业务规则与权限以需求/技术文档为准。

---

## 1. 项目概述

### 1.1 一句话定义

**同站走**是一个面向单所高校的校园同行撮合平台(Mobile Web)。学生发布前往任意地点的出租车/网约车出行计划,其他学生按目的地和时间窗查询可同行计划,经发起人审批后进入站内群聊,共同确认集合信息,再自行通过第三方平台叫车。

### 1.2 产品边界(绝对红线)

| ✅ 做什么 | ❌ 不做什么 |
| --- | --- |
| 同校邀请码准入 + 手机号验证码登录 | 私人车主发布空位、司机入驻 |
| 目的地自由输入(管理员建议只是可选项) | 地图、实时 GPS、路线规划 |
| 审批通过后进入站内文本群聊 | 派单、动态定价、代收车费、支付 |
| 集合卡 + 四位临时同行码协调见面 | 保险、救援、担保、事故赔付 |
| 举报、拉黑、管理员治理 | 多校互通、原生 App |

### 1.3 项目状态

| 项目 | 状态 |
| --- | --- |
| 需求 / 技术 / UI 基线 | ✅ 已完成 |
| 代码实现 | 🚧 从 0 开始(仅有 docs/) |
| 目标发布 | **2026-12-23 前** |
| 技术目标 | 单人在剩余工期内完成开发、部署、测试和比赛演示 |

---

## 2. 技术栈

### 共享基础

| 项目 | 选择 | 版本 |
| --- | --- | --- |
| 语言 | TypeScript strict(含 `noUncheckedIndexedAccess`) | ^5.6 |
| 包管理 | pnpm workspace | >=9 |

### 前端

| 项目 | 选择 | 版本 |
| --- | --- | --- |
| 框架 | React + Vite | React 18, Vite 5 |
| 路由 | React Router | v6 |
| 服务端状态 | TanStack Query | v5 |
| 表单 | React Hook Form + Zod | RHF v7, Zod v3 |
| UI | Tailwind CSS + Radix Primitives | Tailwind v3 |

### 后端

| 项目 | 选择 | 版本 / 说明 |
| --- | --- | --- |
| API 框架 | Fastify | v4 |
| 日志 | Pino | v9 |
| ORM | Prisma | v5 |
| 数据库 | PostgreSQL | 16+ |
| 短信 | 可替换 Provider 接口 `sendCode(phone, code, expiresIn)` | 开发 Mock / 生产阿里云 |
| 加密 | AES-256-GCM(手机号) + HMAC-SHA256(哈希/OTP/埋点 actor) | — |
| 会话 | 32 字节随机令牌 → SHA-256 哈希存储 | HttpOnly Cookie `__Host-sameplace_session` |
| 定时任务 | 进程内 30s 循环 + `pg_try_advisory_lock(823001)` | 任务必须幂等、分批(≤500 行/批) |
| 限流 | Fastify rate-limit 内存实现 | >300 在线后迁移 Redis |

### 测试与部署

| 项目 | 选择 | 版本 |
| --- | --- | --- |
| 测试 | Vitest + Testing Library + Playwright | — |
| 容器 | Docker(单实例 Fastify + Prisma + 托管 PostgreSQL) | — |

### 架构原则

1. **数据库是一致性最终来源** — 余位、成员关系、申请状态由服务端事务保证,前端按钮状态不能作为权限依据
2. **默认拒绝** — 所有私有资源先验证学校、角色、行程成员关系,再返回数据
3. **最小数据** — 不采集实时定位、通讯录、身份证、完整车牌和支付信息
4. **先完成任务再优化架构** — MVP 单应用单体,不提前拆分微服务/引入 Redis/消息队列
5. **确定性匹配** — 时间窗和目的地匹配使用确定性规则,不引入不可解释的推荐分数
6. **可恢复** — 关键写操作支持幂等,数据库支持备份,后台任务可重复执行

---

## 3. 目录结构蓝图

```
sameplace/
├── apps/
│   ├── web/                        # React 前端
│   │   └── src/
│   │       ├── pages/              # 路由页面组件(M01-M11)
│   │       ├── features/           # 业务功能模块
│   │       ├── components/        # 可复用组件(TripCredential, SeatRail 等)
│   │       └── lib/                # api client、query hooks、工具函数
│   └── api/                        # Fastify API
│       └── src/
│           ├── modules/
│           │   ├── auth/           # 登录、注册、邀请码兑换
│           │   ├── campus/         # 学校、集合点、目的地建议
│           │   ├── trips/          # 行程 CRUD、查询、冲突校验
│           │   ├── requests/       # 同行申请、审批
│           │   ├── conversations/   # 群聊消息
│           │   ├── notifications/   # 通知
│           │   ├── telemetry/      # 产品埋点
│           │   ├── safety/         # 举报、拉黑、账号删除
│           │   └── admin/          # 管理员后台
│           ├── jobs/               # 定时任务(过期清理等)
│           ├── plugins/            # Fastify 插件(鉴权、限流等)
│           └── lib/               # 事务、幂等、SQL 工具
├── packages/
│   └── contracts/                  # 共享 Zod schema、枚举、类型
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── docs/                           # 已存在,需求/技术/UI 文档
├── tests/
│   ├── integration/                # API 集成测试
│   └── e2e/                        # Playwright 端到端测试
├── docker-compose.yaml             # 本地 PostgreSQL
├── pnpm-workspace.yaml
└── package.json
```

### API 模块内部约定(禁止在 route handler 中直接堆数据库操作)

```
modules/trips/
├── routes.ts       # Fastify 路由注册
├── service.ts      # 业务逻辑
├── repository.ts   # 数据访问(Prisma / 参数化 SQL)
├── policy.ts       # 权限校验
└── schema.ts       # Zod 请求 / 响应校验
```

---

## 4. 关键业务规则速查

### 4.1 行程状态机

```mermaid
stateDiagram-v2
    [*] --> RECRUITING: 发布成功
    RECRUITING --> LOCKED: 发起人停止招募或到达出发时间
    RECRUITING --> IN_PROGRESS: 发起人确认出发
    LOCKED --> IN_PROGRESS: 发起人确认出发
    IN_PROGRESS --> COMPLETED: 发起人结束行程
    RECRUITING --> CANCELED: 发起人取消
    LOCKED --> CANCELED: 发起人取消
    RECRUITING --> EXPIRED: 超过时间窗结束后 2 小时
    LOCKED --> EXPIRED: 超过时间窗结束后 2 小时
    IN_PROGRESS --> EXPIRED: 超过时间窗结束后 2 小时且未结束
```

### 4.2 申请状态机

```mermaid
stateDiagram-v2
    [*] --> PENDING: 提交申请
    PENDING --> ACCEPTED: 发起人接受
    PENDING --> DECLINED: 发起人拒绝
    PENDING --> CANCELED: 同行者撤回
    PENDING --> EXPIRED: 行程锁定或到达出发时间
    ACCEPTED --> WITHDRAWN: 成员主动退出
    ACCEPTED --> REMOVED: 发起人移出
    ACCEPTED --> COMPLETED: 行程完成
    ACCEPTED --> CANCELED: 发起人取消行程
```

### 4.3 并发安全要点

| 场景 | 规则 |
| --- | --- |
| 接受最后一个余位 | 事务内 `SELECT ... FOR UPDATE` 锁定 Trip,检查 `accepted_count < capacity`,同一事务完成:插入成员记录 + 更新申请状态 + 触发器重算余位 + 创建群聊 + 写入通知 |
| 邀请码兑换 | 事务内校验 `usedCount < maxUses`,原子递增 `usedCount`,同时创建 InviteRedemption 记录 |
| 同时段冲突 | 事务内锁定当前用户行,查询该用户所有有效行程(`RECRUITING / LOCKED / IN_PROGRESS`),检测时间窗重叠 |
| 幂等请求 | 同键同请求体 → 返回首次结果;同键不同请求体 → `409 IDEMPOTENCY_KEY_REUSED` |
| Prisma 死锁 | 锁定顺序固定 `users` → `trips`;捕获 `40001`/`40P01` 后最多重试 3 次,20–100ms 随机退避 |

### 4.4 时间重叠判定

查询匹配条件(行程时间窗与用户输入时间窗):
```sql
LEAST(window_end, $input_end)
- GREATEST(window_start, $input_start)
>= interval '15 minutes'
```

同时段冲突条件(用户不能同时拥有两条有效行程):
```
existing.window_start < requested.window_end
AND existing.window_end > requested.window_start
```

### 4.5 容量约束

| 规则 | 值 |
| --- | --- |
| 总人数(含发起人) | 2–4 人 |
| 行程发布时间窗长度 | 30–120 分钟 |
| 最早出发时间 | 不得早于当前时间 15 分钟 |
| 最晚到达 | 必须晚于出发时间窗开始 |
| 提前发布 | 最多 7 个自然日 |
| 有效行程时间窗 | 不得重叠 |
| 同一行程同一用户 | 只能有一个 PENDING 或 ACCEPTED 申请 |

### 4.6 权限速查

| 操作 | 权限 |
| --- | --- |
| 查看同行大厅 | 所有人(含未登录) |
| 查看行程详情 | 同校用户(展示脱敏信息) |
| 查看群聊 / 集合卡 | 发起人和已通过成员 |
| 发布计划 | 登录 + 已完成校园邀请 |
| 编辑计划 | 仅发起人,且尚无已通过成员 |
| 审批申请 | 仅发起人 |
| 接受最后一个余位 | 仅发起人 + 事务内校验 |
| 移出已通过成员 | 仅发起人 + 出发前 + 选择原因 |
| 发送群聊消息 | 仅有效成员,单条 1–500 字符,每用户每行程每小时限流 60 条 |
| 管理后台 | 仅管理员 |

---

## 5. API 与安全规范

### 5.1 统一响应

成功:
```json
{ "data": { ... } }
```

错误:
```json
{
  "error": {
    "code": "TRIP_FULL",
    "message": "该行程已满员",
    "requestId": "req_123",
    "details": { "tripId": "uuid" }
  }
}
```

### 5.2 关键错误码

| HTTP | Code | 场景 |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | 参数格式或业务校验失败 |
| 401 | `UNAUTHENTICATED` | 会话不存在或过期 |
| 403 | `FORBIDDEN` | 无对象级权限(与 404 配合,不泄露资源是否存在) |
| 404 | `NOT_FOUND` | 资源不存在或不可见 |
| 409 | `TRIP_FULL` | 接受申请时已无余位 |
| 409 | `SCHEDULE_CONFLICT` | 用户存在重叠行程(响应含冲突行程摘要) |
| 409 | `VERSION_CONFLICT` | 行程版本已变化 |
| 409 | `IDEMPOTENCY_KEY_REUSED` | 同幂等键但请求体不同 |
| 410 | `TRIP_EXPIRED` | 目标已过期 |
| 429 | `RATE_LIMITED` | 触发限流,响应带 `Retry-After` |
| 503 | `TRANSACTION_RETRY_EXHAUSTED` | 死锁重试耗尽,响应带 `Retry-After` |

### 5.3 Cookie Session

- 名称: `__Host-sameplace_session`
- 属性: `Secure; HttpOnly; SameSite=Lax; Path=/`
- 闲置 7 天失效,绝对 30 天失效
- 敏感操作(账号删除、数据导出)要求 10 分钟内重新验证(REAUTH 验证码)

### 5.4 安全红线(绝对禁止)

| 禁止项 | 说明 |
| --- | --- |
| 敏感数据进入日志 | 手机号、验证码、令牌、聊天正文、邀请码、完整车牌不得出现在普通日志、埋点、错误堆栈 |
| 公开仓库提交密钥 | `.env` 已在 .gitignore;密钥通过环境变量注入 |
| 通配 CORS | 必须显式校验 `Origin` 与 `APP_ORIGIN` 一致 |
| 可点击外链 | MVP 群聊消息中的外链标准化后拒绝,显示时按纯文本处理 |
| 前端乐观扣减余位 | 余位变化必须以服务端事务结果为准 |
| 未登录靠前端隐藏入口 | 所有受保护路由必须后端二次校验,401 + 前端跳转双重守卫 |

### 5.5 手机号处理

- 规范化为 E.164(中国大陆默认 `+86`)
- 加密:AES-256-GCM,密文 + 密钥版本存入 `phone_ciphertext`
- 唯一查询:`HMAC-SHA256(phone, PHONE_HASH_PEPPER)` 存入 `phone_hash`
- 验证码:HMAC 哈希保存,5 分钟过期,一次性使用

---

## 6. 测试与开发顺序

### 6.1 测试层级

| 层级 | 范围 | 工具 |
| --- | --- | --- |
| 单元测试 | 时间重叠、容量、状态机、别名规范化、输入校验 | Vitest |
| 接口集成 | 认证、权限、事务、幂等、错误码 | Vitest + Testcontainers PostgreSQL |
| 组件测试 | 表单、状态提示、权限视图 | Testing Library |
| E2E | 两用户发布 → 申请 → 审批 → 聊天 → 结束 | Playwright |
| 并发测试 | 两人同时竞争最后余位 | 并行 API 请求 |
| 安全测试 | 越权、CSRF、XSS、枚举、限流 | 自动化 + 手工 |
| 数据测试 | 埋点白名单、脱敏、保留期、导出过期 | Vitest + 集成测试 |

### 6.2 必测场景(完整清单见需求文档第 14.2 节)

- **AC-06**:两人同时竞争最后一个余位 → 恰好一人成功
- **AC-16**:已有 10:00–11:00 行程,再申请 10:30–11:30 → `SCHEDULE_CONFLICT`
- **AC-17**:同幂等键重试 / 复用不同请求 → 分别返回正确结果
- **AC-21**:发布未收录地点"江湾体育中心"并搜索、申请 → 全链路可用
- **AC-22**:直接打开并刷新 M01–M11 全部路由 → 页面正确,无空白

### 6.3 四阶段开发顺序

| 阶段 | 时间 | 交付 |
| --- | --- | --- |
| **脚手架与数据层** | 11/30 – 12/2 | Prisma schema + 迁移、pnpm workspace、登录/邀请码 API + 前端、演示数据 seed |
| **核心闭环** | 12/3 – 12/10 | 行程发布/查询/详情、同时段冲突校验、申请/审批事务、余位并发安全、幂等中间件 |
| **协作与通知** | 12/11 – 12/16 | 群聊 + 轮询、通知中心、集合卡 + 叫车状态、举报/拉黑、个人信息导出/删除 |
| **打磨与部署** | 12/17 – 12/23 | 移动端适配、加载/空/错误状态、并发 + 恢复验证、公开部署、演示准备 |

> 任何延误优先削减管理端非核心样式和 P1 功能,**绝不削减权限、幂等、过期和并发正确性**。

---

## 7. Agent 行为准则

1. **先读后写** — 编码前必须完整阅读相关模块的 docs/ 文档
2. **契约先行** — 先写 Zod schema(在 `packages/contracts`),再实现前后端
3. **原子提交** — 一个 Agent 任务完成一件事
4. **测试伴随** — 关键业务逻辑必须同时写单元测试
5. **安全敏感** — 遇到权限、并发、敏感数据处理,先明确再动手
6. **不要过度设计** — MVP 范围冻结,P0 之外的功能一律标记为 P1
7. **中文输出** — 所有面向用户的文案、注释、错误信息用中文;代码中变量名、枚举、错误码用英文
8. **UI 契约不可偏离** — 任何前端界面改动必须先读 `docs/UI契约-OpenDesign.md`,复用 `apps/web/src/styles/design.css` 的令牌与类名;不得引入新的设计系统、颜色、圆角、字体或 UI 组件库;新页面必须复用既有页面壳与组件契约并完成 360/390/430px 验收

---

## 8. 快速参考

### 启动本地开发

```bash
# 1. 启动 PostgreSQL
docker compose up -d db

# 2. 安装依赖
pnpm install

# 3. 数据库迁移
pnpm prisma:migrate

# 4. Seed 演示数据(Phase 1)
pnpm db:seed

# 5. 并行启动前后端
pnpm dev
```

### 关键端口

| 服务 | 端口 |
| --- | --- |
| Web(开发) | 5173 |
| API(开发) | 3000 |
| PostgreSQL | 5432 |
| Demo PostgreSQL | 5433 |

### M01–M11 路由与权限

| 路由 | 页面 | 权限 | 直接打开 |
| --- | --- | --- | --- |
| `/` | M01 同行大厅 | 公开 | ✅ |
| `/trips/:id` | M02 行程详情 | 同校用户 | ✅(无权显示安全说明) |
| `/trips/:id?join=1` | M03 申请面板 | 登录 + 同校 + 可申请 | ✅(URL 状态面板) |
| `/trips/new` | M04 发布计划 | 登录 + 校园邀请 | ✅(未登录跳转 /login?returnTo=) |
| `/trips/:id/requests` | M05 申请审批 | 仅发起人 | ✅(无权显示 403) |
| `/trips/:id/chat` | M06 行程群 | 已通过成员 | ✅(无权显示 403) |
| `/login` | M07 登录 | 公开 | ✅ |
| `/messages` | M08 消息中心 | 登录 | ✅ |
| `/me` | M09 我的 | 登录 | ✅ |
| `/help` | M10 帮助与安全 | 公开 | ✅ |
| `/admin` | M11 管理后台 | 仅管理员 | ✅ |

> 当前前端使用 `HashRouter`(为支持 `dist/index.html` 离线双击运行),浏览器地址形如 `#/trips/new`,路径语义与上表一致。M11 管理后台已提供本地示例实现,仅对管理员示例身份开放。

### 高频错误文案(前端展示)

| 场景 | 文案 |
| --- | --- |
| 时间冲突 | "这个时间你已经有一条同行。先退出原计划,再申请这一条。" |
| 并发满员 | "就在刚才,这趟同行已满员。" |
| 权限不足 | "只有发起人和已通过成员可以进入这里。" |
| 网络失败 | "没有发送成功。你的输入已保留,可以重试。" |
| 会话过期 | "登录已过期,请重新验证。你的草稿已保留。" |

---

> **最后提醒**:这是一个单人可在剩余工期内完成的 MVP。每一行代码都要服务于"让评审在 90 秒内看见一个完整的同行闭环"。不要为了技术展示加入地图、支付、GPS 或司机审核,那会削弱主线。
