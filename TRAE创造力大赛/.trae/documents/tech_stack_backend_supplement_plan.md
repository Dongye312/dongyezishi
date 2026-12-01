# 在技术栈表格中明确后端层分组 实施计划

## Repository Research

**当前状态**:第 2 节技术栈是一张平铺的纯表格,11 行全部在同一个视觉层级:
```
语言 | TypeScript strict
包管理 | pnpm workspace
前端 | React + Vite         ← 前端层混在平铺中
路由 | React Router
服务端状态 | TanStack Query
表单 | React Hook Form + Zod
UI | Tailwind CSS + Radix
API | Fastify + Pino        ← 后端层混在平铺中
ORM | Prisma
数据库 | PostgreSQL
测试 | Vitest + Testing Library + Playwright
```

**用户反馈核心问题**:后端层没有作为独立区域出现。当前表格无法让 Agent 一眼看出"哪些属于前端、哪些属于后端、哪些是共享基础设施"。

## Files and Modules

- `Agents.md` 第 2 节 — 重写技术栈表格为带分组标题的结构

## Implementation Steps

### Step 1:把平铺表格改写为分层分组

**不改内容,只改组织方式**,用 markdown 标题或加粗分隔三组:
1. **共享基础**:TypeScript、pnpm workspace
2. **前端**:React + Vite、React Router、TanStack Query、React Hook Form + Zod、Tailwind + Radix
3. **后端**:Fastify + Pino、Prisma、PostgreSQL(加版本)
4. **测试与部署**:Vitest + Testing Library + Playwright、Docker

后端层作为独立分组明确出现,让 Agent 一眼看到。

### Step 2:在后端分组下补充缺失的后端组件行

在现有 3 行后端基础上,从技术设计文档补齐高频项(简短版):
- 短信:可替换 Provider 接口(开发 Mock / 生产阿里云)
- 加密:AES-256-GCM(手机号) + HMAC-SHA256(哈希/OTP/埋点 actor)
- 会话:32 字节随机令牌 → SHA-256 哈希存储(HttpOnly Cookie)
- 定时任务:进程内 30s 循环 + `pg_try_advisory_lock`
- 限流:Fastify rate-limit 内存实现(>300 在线后考虑 Redis)

每行保持短,不展开。

## Dependencies and Considerations

- 所有内容从 docs/ 文档提取
- 改动范围控制在第 2 节,不动其他章节
- 保持速查风格,每个后端组件一行

## Validation

- 表格按 4 组清晰排列,**后端分组标题明确可见**
- 后端组件完整覆盖技术设计文档
- 总行数控制在 20 行以内

## Risks

- 无:这是纯组织方式调整 + 补充组件,无架构决策
