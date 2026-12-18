// Docker-free local PostgreSQL 16 for development and tests. Data lives in apps/api/.dev-db (git-ignored).
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(__dirname, '..', '.dev-db');
const pg = new EmbeddedPostgres({
  databaseDir: dir, user: 'datainvest', password: 'datainvest_dev', port: 5433, persistent: true,
});

async function main() {
  if (!existsSync(resolve(dir, 'PG_VERSION'))) await pg.initialise();
  await pg.start();
  try { await pg.createDatabase('datainvest'); } catch { /* already exists */ }
  try { await pg.createDatabase('datainvest_test'); } catch { /* already exists */ }
  console.log('PostgreSQL ready on localhost:5433 (databases: datainvest, datainvest_test). Press Ctrl+C to stop.');
  const stop = async () => { await pg.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
void main();
