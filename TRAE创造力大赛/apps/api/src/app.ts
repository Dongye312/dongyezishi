/**
 * 同站走 Fastify 应用构建器
 * 供 index.ts 启动与集成测试复用,插件注册顺序严格按 Agents.md §5.6
 */
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import Fastify from 'fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Pino from 'pino';
import { prisma } from './lib/prisma.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerDiscoveryRoutes } from './routes/discovery.js';
import { registerTripRoutes } from './routes/trips.js';
import { registerRequestRoutes } from './routes/requests.js';
import { registerTripLifecycleRoutes } from './routes/tripLifecycle.js';
import { registerMeetingRoutes } from './routes/meeting.js';
import { registerMessageRoutes } from './routes/messages.js';
import { registerNotificationRoutes } from './routes/notifications.js';
import { registerAccountRoutes } from './routes/account.js';

// 开发环境加载仓库根目录的 .env(cwd 为 apps/api 或仓库根均可)
// 注意:已存在的环境变量优先,不会被文件覆盖
for (const candidate of [path.resolve(process.cwd(), '../../.env'), path.resolve(process.cwd(), '.env')]) {
  try {
    process.loadEnvFile(candidate);
    break;
  } catch {
    // 文件不存在时忽略,生产环境通过系统环境变量注入
  }
}

const webIndexCandidates = [
  process.env.WEB_DIST_PATH,
  path.resolve(process.cwd(), '../web/dist/index.html'),
  path.resolve(process.cwd(), 'apps/web/dist/index.html'),
].filter((value): value is string => Boolean(value));

/** 仅放行配置的源;开发环境额外放行本机与局域网端口 */
function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const configured = (process.env.APP_ORIGIN ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (configured.includes(origin)) return true;
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const url = new URL(origin);
    if (url.port !== '3000' && url.port !== '5173') return false;
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return true;
    return /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname);
  } catch {
    return false;
  }
}

export async function buildApp() {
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
    trustProxy: process.env.TRUST_PROXY === 'true',
  });

  // 1. Helmet — 安全响应头
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // 单文件构建会把 JS 内联进 index.html,因此允许内联脚本
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        // 局域网 HTTP 访问时不能强制升级到 HTTPS,否则页面内的 fetch 会全部失败
        upgradeInsecureRequests: null,
      },
    },
  });

  // 2. CORS
  await app.register(cors, {
    origin: (origin, cb) => {
      if (isAllowedOrigin(origin ?? undefined)) return cb(null, true);
      // 返回 false 时不下发 CORS 头,由浏览器拒绝;不要抛错,避免变成 500
      return cb(null, false);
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

  // ===== API v1 =====
  app.register(
    async (api) => {
      api.get('/', async () => ({
        name: 'sameplace-api',
        version: '0.1.0',
        demoMode: process.env.DEMO_MODE === 'true' || process.env.NODE_ENV !== 'production',
      }));
      await registerAuthRoutes(api);
      await registerTripRoutes(api);
      await registerRequestRoutes(api);
      await registerTripLifecycleRoutes(api);
      await registerMeetingRoutes(api);
      await registerMessageRoutes(api);
      await registerNotificationRoutes(api);
      await registerDiscoveryRoutes(api);
      await registerAccountRoutes(api);
    },
    { prefix: '/api/v1' },
  );

  // ===== 生产构建的前端静态页面 =====
  // 按文件修改时间缓存:前端重新构建后无需重启 API 也能返回最新页面
  let webIndexCache: { path: string; mtimeMs: number; html: string } | null = null;

  async function loadWebIndex(): Promise<string | null> {
    for (const candidate of webIndexCandidates) {
      try {
        const info = await stat(candidate);
        if (
          webIndexCache &&
          webIndexCache.path === candidate &&
          webIndexCache.mtimeMs === info.mtimeMs
        ) {
          return webIndexCache.html;
        }
        const html = await readFile(candidate, 'utf8');
        webIndexCache = { path: candidate, mtimeMs: info.mtimeMs, html };
        app.log.info({ path: candidate }, 'Web app index loaded');
        return html;
      } catch {
        // 尝试下一个候选路径
      }
    }
    webIndexCache = null;
    app.log.warn({ candidates: webIndexCandidates }, 'Web app index not found, run web build first');
    return null;
  }

  async function serveWebIndex(_request: FastifyRequest, reply: FastifyReply) {
    const html = await loadWebIndex();
    if (!html) {
      return reply.code(503).send({
        error: {
          code: 'WEB_NOT_BUILT',
          message: '前端构建产物不存在,请先运行 pnpm --filter @sameplace/web run build',
        },
      });
    }
    // 禁止缓存单页应用入口,避免移动端停留在旧的连接状态页面
    return reply
      .header('Cache-Control', 'no-store, no-cache, must-revalidate')
      .header('Pragma', 'no-cache')
      .header('Expires', '0')
      .type('text/html; charset=utf-8')
      .send(html);
  }

  app.get('/', serveWebIndex);
  app.get('/index.html', serveWebIndex);

  app.setNotFoundHandler(async (request, reply) => {
    const wantsHtml = (request.headers.accept ?? '').includes('text/html');
    if (request.method === 'GET' && wantsHtml && !request.url.startsWith('/api')) {
      return serveWebIndex(request, reply);
    }
    return reply.code(404).send({ error: { code: 'NOT_FOUND', message: '资源不存在' } });
  });

  return app;
}