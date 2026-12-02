/**
 * 同站走 Fastify API 入口
 * 应用构建逻辑在 app.ts,便于集成测试直接 inject 而不实际监听端口
 */
import { buildApp } from './app.js';
import { startTripExpiryJob, stopTripExpiryJob } from './jobs/expireTrips.js';
import { prisma } from './lib/prisma.js';

const app = await buildApp();
const port = Number(process.env.PORT ?? 3000);
const host = '0.0.0.0';

await app.listen({ port, host });
app.log.info({ port }, 'Sameplace API listening');
startTripExpiryJob();

// 优雅关闭
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    app.log.info({ signal }, 'Shutting down...');
    stopTripExpiryJob();
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}