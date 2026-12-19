// Developer helper for testing only: marks one investor's identity check as approved.
// Usage: pnpm --filter @datainvest/api dev:approve-kyc someone@example.com
// It refuses to run unless TEST_MODE=1 is in apps/api/.env (that switch cannot be on in production).
const fs = require('fs');
const path = require('path');
const env = {};
for (const l of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const email = (process.argv[2] || '').toLowerCase();
if (env.TEST_MODE !== '1') { console.log('Refused: TEST_MODE is not 1 in .env.'); process.exit(1); }
if (!email) { console.log('Give the investor email.'); process.exit(1); }
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: env.DIRECT_URL || env.DATABASE_URL });
  await c.connect();
  const r = await c.query(`UPDATE "Investor" SET "kycStatus"='APPROVED' WHERE "userId" IN (SELECT id FROM "User" WHERE email=$1 AND role='INVESTOR')`, [email]);
  console.log(r.rowCount ? `Identity marked as approved for ${email}` : `No investor found with ${email}`);
  await c.end();
})().catch((e) => { console.log('Failed:', e.message); process.exit(1); });
