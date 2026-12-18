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

/** Tests run on the Neon database from apps/api/.env. resetDb refuses if real people's data is in it. */
export function testDb() {
  const env = readEnv();
  const url = env.DATABASE_URL;
  const direct = env.DIRECT_URL || url;
  if (!url) throw new Error('DATABASE_URL is missing in apps/api/.env');
  return { url, direct: direct as string };
}
