import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { testDb } from './test/test-db';

const DB = testDb();

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 180_000, hookTimeout: 180_000,
    env: {
      NODE_ENV: 'test',
      APP_ENV: 'development',
      DATABASE_URL: DB.url,
      DIRECT_URL: DB.direct,
      DB_SCHEMA: DB.schema,
      TESTS_ON_ISOLATED_DB: '1',
      JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret-1234',
      FIELD_ENCRYPTION_KEY: '11'.repeat(32),
      HMAC_KEY: 'test-hmac-key-test-hmac-key-test-hmac-1234',
      SMTP_HOST: 'localhost',
      THROTTLE_OFF: '1',
      TEST_MODE: '0', // tests must follow the real rules, never the developer shortcut
    },
  },
});
