import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const apiRoot = path.dirname(fileURLToPath(import.meta.url));

/** 读取仓库根 .env,避免在配置中硬编码数据库口令 */
function readEnvFile(file: string): Record<string, string> {
  try {
    const result: Record<string, string> = {};
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const separator = trimmed.indexOf('=');
      if (separator < 0) continue;
      result[trimmed.slice(0, separator)] = trimmed.slice(separator + 1);
    }
    return result;
  } catch {
    return {};
  }
}

const rootEnv = readEnvFile(path.resolve(apiRoot, '../../.env'));
const baseUrl =
  process.env.DATABASE_URL ??
  rootEnv.DATABASE_URL ??
  'postgresql://sameplace:sameplace_dev@localhost:5432/sameplace';

// 使用独立 schema,测试不会触碰 public 下的开发数据
const testUrl = new URL(baseUrl);
testUrl.searchParams.set('schema', 'sameplace_test');

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 180_000,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: testUrl.toString(),
      SESSION_SECRET: 'test-session-secret',
    },
  },
});