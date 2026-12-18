import { execSync } from 'node:child_process';

import { testDb } from './test-db';

export default function setup() {
  const DB = testDb();
  // Bring the database up to date.
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: DB.url,
      DIRECT_URL: DB.direct,
    },
  });
}

/** After the run the tables are empty, so put the Super Admin back. */
export function teardown() {
  const DB = testDb();
  execSync('npx tsx prisma/seed.ts', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: DB.url, DIRECT_URL: DB.direct } });
}
