import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 在独立 schema 中同步表结构(测试库无迁移历史,用 db push 更直接)
execSync('pnpm exec prisma db push --skip-generate --accept-data-loss --schema ../../prisma/schema.prisma', {
  cwd: apiRoot,
  env: process.env,
  stdio: 'pipe',
});

// db push 不会执行业务触发器,单独安装 acceptedCount 重算触发器
execSync('pnpm exec prisma db execute --file ../../prisma/accepted_count_trigger.sql --schema ../../prisma/schema.prisma', {
  cwd: apiRoot,
  env: process.env,
  stdio: 'pipe',
});

const { prisma } = await import('../src/lib/prisma.js');

const school = await prisma.school.upsert({
  where: { id: '11111111-1111-4111-8111-111111111111' },
  update: { status: 'ACTIVE' },
  create: { id: '11111111-1111-4111-8111-111111111111', name: '测试大学', status: 'ACTIVE' },
});

await prisma.pickupPoint.upsert({
  where: { id: '22222222-2222-4222-8222-222222222222' },
  update: { schoolId: school.id, status: 'ACTIVE' },
  create: {
    id: '22222222-2222-4222-8222-222222222222',
    schoolId: school.id,
    name: '东门',
    description: '校门口保安亭旁',
    sortOrder: 1,
    status: 'ACTIVE',
  },
});