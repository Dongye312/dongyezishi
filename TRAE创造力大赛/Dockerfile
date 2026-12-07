# 同站走生产镜像:构建前端产物,运行 Fastify API(同源托管前端)
FROM node:20-alpine

RUN corepack enable && apk add --no-cache openssl

WORKDIR /app

# 先复制依赖清单,利用 Docker 层缓存
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile

# 复制源码并构建前端
COPY . .
RUN pnpm prisma generate
RUN pnpm --filter @sameplace/web run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

# 启动前应用数据库迁移;seed 需手动执行,避免误清数据
# 手动初始化基础数据: docker compose exec api pnpm run prisma:seed
CMD ["sh", "-c", "pnpm run prisma:deploy && pnpm --filter @sameplace/api exec tsx src/index.ts"]