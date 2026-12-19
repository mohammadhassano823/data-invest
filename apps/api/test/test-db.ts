import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function readEnv(): Record<string, string> {
  const file = resolve(process.cwd(), '.env');
  const out: Record<string, string> = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]!] = m[2]!.replace(/^["']|["']$/g, '');
  }
  return out;
}

export const TEST_SCHEMA = 'di_test';

/**
 * Tests run in their own schema ("di_test") inside the same Neon database, so the real tables (schema "public") are never touched.
 * They use the direct (non-pooled) link because the schema is chosen per connection.
 */
export function testDb() {
  const env = readEnv();
  const base = env.DIRECT_URL || env.DATABASE_URL;
  if (!base) throw new Error('DIRECT_URL is missing in apps/api/.env');
  const join = base.includes('?') ? '&' : '?';
  return { url: base, direct: base, migrateUrl: `${base}${join}schema=${TEST_SCHEMA}`, schema: TEST_SCHEMA };
}
