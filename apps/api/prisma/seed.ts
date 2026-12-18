import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import type { LedgerAccountType } from '../src/generated/prisma/enums';
import { hashPassword } from '../src/auth/password';
import { SETTING_DEFAULTS } from '../src/common/services/settings.service';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const PLATFORM_ACCOUNTS: LedgerAccountType[] = [
  'INVESTOR_MONEY_BANK', 'COMPANY_BANK', 'CAPITAL_IN_BUSINESS', 'RETURN_POOL', 'COMMISSION_COST',
  'FEE_INCOME', 'SHARE_MONEY', 'OWNER_MONEY', 'EXTERNAL',
];

const DRAFT_TEXT = 'DRAFT. This text must be replaced with the approved legal document before launch.';

async function main() {
  // Default settings
  for (const [key, value] of Object.entries(SETTING_DEFAULTS)) {
    await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }

  // One Super Admin who must change the password at first login
  const email = (process.env.SUPER_ADMIN_EMAIL ?? 'admin@datainvest.local').toLowerCase();
  const exists = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
  if (!exists) {
    const temp = process.env.SUPER_ADMIN_TEMP_PASSWORD;
    if (!temp || temp.length < 10) throw new Error('Set SUPER_ADMIN_TEMP_PASSWORD (10+ characters) before seeding');
    await prisma.user.create({
      data: {
        email, phone: process.env.SUPER_ADMIN_PHONE ?? '+60000000000', passwordHash: await hashPassword(temp),
        role: 'SUPER_ADMIN', mustChangePassword: true, emailVerifiedAt: new Date(),
      },
    });
    console.log(`Super Admin created: ${email} (must change password at first login)`);
  }

  // Platform and company money accounts with zero balance
  for (const type of PLATFORM_ACCOUNTS) {
    const found = await prisma.ledgerAccount.findFirst({ where: { type, userId: null } });
    if (!found) await prisma.ledgerAccount.create({ data: { type } });
  }

  // Draft legal documents
  for (const [type, title] of [
    ['TERMS', 'Terms and Conditions'], ['PRIVACY', 'Privacy Policy'],
    ['RISK_DISCLOSURE', 'Risk Disclosure'], ['INVESTOR_AGREEMENT', 'Investor Agreement'],
  ] as const) {
    await prisma.legalDocument.upsert({
      where: { type_version: { type, version: 1 } }, update: {},
      create: { type, version: 1, title, text: DRAFT_TEXT, status: 'DRAFT' },
    });
  }

  // Empty website pages
  for (const [slug, title] of [
    ['home', 'Home'], ['about', 'About'], ['how-it-works', 'How It Works'],
    ['contact', 'Contact'], ['shareholders', 'Shareholder Information'],
  ] as const) {
    await prisma.websitePage.upsert({ where: { slug }, update: {}, create: { slug, title, sections: [], status: 'DRAFT' } });
  }

  // One payment method, switched off until the client checks it
  if ((await prisma.paymentMethod.count()) === 0) {
    await prisma.paymentMethod.create({
      data: {
        name: 'Manual bank transfer', bankName: 'To be confirmed', accountName: 'To be confirmed',
        accountNumber: 'To be confirmed', instructions: 'Bank details will be added after the client confirms them.',
        minAmount: 0, maxAmount: 0, enabled: false,
      },
    });
  }
  console.log('Seed complete');
}

main().then(() => prisma.$disconnect()).catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
