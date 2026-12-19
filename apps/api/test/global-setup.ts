import { execSync } from 'node:child_process';
import { testDb } from './test-db';

/** Brings the separate test schema up to date. The real tables are not involved. */
export default function setup() {
  const DB = testDb();
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: DB.migrateUrl, DIRECT_URL: DB.migrateUrl } });
}
