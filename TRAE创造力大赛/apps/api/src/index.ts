/**
 * 同站走 Fastify API 入口
 * 插件注册顺序严格按 Agents.md §5.6 后端中间件栈
 */
import path from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Pino from 'pino';
import { prisma } from './lib/prisma.js';
import { registerDiscoveryRoutes } from './routes/discovery.js';

// 开发环境加载仓库根目录的 .env(cwd 为 apps/api 或仓库根均可)
for (const candidate of [path.resolve(process.cwd(), '../../.env'), path.resolve(process.cwd(), '.env')]) {
  try {
    process.loadEnvFile(candidate);
    break;
  } catch {
    // 文件不存在时忽略,生产环境通过系统环境变量注入
  }
}

const logger = Pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: ['phone', 'code', 'cookie', 'authorization', 'secret', 'token', 'password'],
    censor: '[REDACTED]',
  },
});

const app = Fastify({
  logger,
  genReqId: () => `req_${crypto.randomUUID()}`,
});

// ===== 数据库 =====
export { prisma };

// ===== 插件注册(顺序敏感) =====

// 1. Helmet — 安全响应头
await app.register(helmet, {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
    },
  },
});

// 2. CORS — 严格 Origin,禁用通配
await app.register(cors, {
  origin: (origin, cb) => {
    const allowed = process.env.APP_ORIGIN;
    if (!origin || origin === allowed) return cb(null, true);
    return cb(new Error('CORS forbidden'), false);
  },
  credentials: true,
});

// 3. Cookie
await app.register(cookie, {
  secret: process.env.SESSION_SECRET ?? 'dev-secret-change-me',
  hook: 'onRequest',
});

// 4. 限流(全局默认,具体端点可覆盖)
await app.register(rateLimit, {
  global: true,
  max: 300,
  timeWindow: '1 minute',
});

// ===== 系统端点 =====

app.get('/healthz', async () => ({ status: 'ok' }));

app.get('/readyz', async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'ready', db: 'connected' };
  } catch {
    return { status: 'not_ready', db: 'disconnected' };
  }
});

// ===== API v1 占位路由 =====
// Phase 2 各模块路由将在此挂载
app.register(async (api) => {
  api.get('/', async () => ({
    name: 'sameplace-api',
    version: '0.1.0',
    demoMode: process.env.DEMO_MODE === 'true',
  }));
  await registerDiscoveryRoutes(api);
}, { prefix: '/api/v1' });

// ===== 启动 =====
const port = Number(process.env.PORT ?? 3000);
const host = '0.0.0.0';

app.listen({ port, host }).then(() => {
  logger.info({ port }, 'Sameplace API listening');
});

// 优雅关闭
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    logger.info({ signal }, 'Shutting down...');
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}
