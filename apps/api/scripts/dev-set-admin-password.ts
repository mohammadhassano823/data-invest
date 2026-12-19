// Developer helper for testing only: sets the Super Admin password directly (skips the strength rules).
// Usage: NEW_PW='...' pnpm --filter @datainvest/api exec tsx scripts/dev-set-admin-password.ts
// Refuses to run unless TEST_MODE=1 is in apps/api/.env. The password is never written to any file.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { hashPassword } from '../src/auth/password';

async function main() {
  if (process.env.TEST_MODE !== '1') throw new Error('Refused: TEST_MODE is not 1 in .env.');
  const pw = process.env.NEW_PW;
  if (!pw) throw new Error('Give the new password in NEW_PW.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });
  const admin = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
  if (!admin) throw new Error('No Super Admin found.');
  await prisma.user.update({ where: { id: admin.id }, data: { passwordHash: await hashPassword(pw), mustChangePassword: false, failedLogins: 0, lockedUntil: null } });
  console.log(`Password updated for ${admin.email}. No forced change at next login.`);
  await prisma.$disconnect();
}
main().catch((e) => { console.log(e.message); process.exit(1); });
