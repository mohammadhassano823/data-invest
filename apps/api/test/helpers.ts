import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/auth/password';
import { MailService } from '../src/common/services/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

export const sentMail: { to: string; subject: string; text: string }[] = [];

export async function createApp(): Promise<INestApplication> {
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailService)
    .useValue({
      send: async (to: string, subject: string, text: string) => {
        sentMail.push({ to, subject, text });
        return true;
      },
    })
    .compile();
  const app = mod.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return app;
}

/** Latest 6-digit code emailed to this address. */
export function lastOtp(email: string): string {
  const m = [...sentMail].reverse().find((x) => x.to === email.toLowerCase());
  const code = m && /\b(\d{6})\b/.exec(m.text)?.[1];
  if (!code) throw new Error(`No OTP emailed to ${email}`);
  return code;
}

export async function resetDb(prisma: PrismaService) {
  // Safety: this wipes every table. It refuses if anyone other than the seeded admin or a test address exists,
  // so real investors' data can never be erased by a test run.
  if (process.env.TESTS_ON_ISOLATED_DB !== '1') throw new Error('resetDb refused: not started through the test config');
  const users = await prisma.user.findMany({ select: { email: true } });
  const real = users.filter((u) => !/@(example.com|test\.local|datainvest\.local|x\.com|deleted\.invalid)$/i.test(u.email));
  if (real.length > 0) throw new Error(`resetDb refused: the database holds ${real.length} real account(s). Tests will not erase them.`);
  const schema = process.env.DB_SCHEMA;
  if (!schema || schema === 'public') throw new Error('resetDb refused: tests must run in their own schema, never in the real one.');
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = ${schema} AND tablename <> '_prisma_migrations'`;
  const list = rows.map((r) => `"${schema}"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
  sentMail.length = 0;
}

export async function seedBasics(prisma: PrismaService) {
  // Most tests register without an agent; tests for the agent-code rule switch it on themselves.
  await prisma.setting.upsert({ where: { key: 'registration.requireAgentCode' }, update: { value: false }, create: { key: 'registration.requireAgentCode', value: false } });
  for (const [type, title] of [['TERMS', 'Terms'], ['PRIVACY', 'Privacy'], ['RISK_DISCLOSURE', 'Risk']] as const) {
    await prisma.legalDocument.create({ data: { type, version: 1, title, text: 'test', status: 'PUBLISHED', publishedAt: new Date() } });
  }
  await prisma.user.create({
    data: {
      email: 'admin@test.local', phone: '+60111111111', passwordHash: await hashPassword('Admin-Strong-Pass-1'),
      role: 'SUPER_ADMIN', mustChangePassword: true, emailVerifiedAt: new Date(),
    },
  });
}

export const reg = (over: Record<string, unknown> = {}) => ({
  fullName: 'Aisha Rahman', email: 'aisha@example.com', phone: '+60123456789', country: 'MY',
  password: 'Correct-Horse-9', confirmPassword: 'Correct-Horse-9',
  acceptTerms: true, acceptPrivacy: true, acceptRisk: true, ...over,
});

/** Logs in through the real endpoints (including the email code when needed) and returns the access token. */
export async function loginAs(http: () => import('supertest').Agent | any, email: string, password: string): Promise<string> {
  const r = await http().post('/api/auth/login').send({ email, password }).expect(200);
  if (r.body.otpRequired) {
    return (await http().post('/api/auth/login/verify-otp').send({ email, code: lastOtp(email) }).expect(200)).body.accessToken as string;
  }
  return r.body.accessToken as string;
}

export const STRONG = 'Strong-Pass-Number-1';

/** One admin and one investor, ready to use. Returns their tokens and ids. */
export async function makeAdminAndInvestor(prisma: PrismaService, http: () => any) {
  const pw = await hashPassword(STRONG);
  await prisma.user.update({ where: { email: 'admin@test.local' }, data: { mustChangePassword: false, passwordHash: pw } });
  const inv = await prisma.user.create({
    data: { email: 'inv@example.com', phone: '+60122222222', passwordHash: pw, role: 'INVESTOR', emailVerifiedAt: new Date(),
      investor: { create: { fullName: 'Inv One', country: 'MY', kycStatus: 'APPROVED' } } },
    include: { investor: true },
  });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@test.local' } });
  return {
    adminToken: await loginAs(http, 'admin@test.local', STRONG),
    investorToken: await loginAs(http, 'inv@example.com', STRONG),
    adminId: admin.id, investorUserId: inv.id, investorId: inv.investor!.id,
  };
}

export const planBody = (over: Record<string, unknown> = {}) => ({
  name: 'Daily Profit Plan', description: 'RM 100 earns RM 80 over 28 days.', isPublic: true,
  amountFixed: true, minAmount: '100.00', maxAmount: '100.00',
  profitMethod: 'PERCENT_FULL_TERM', roiPercent: '80', durationValue: 28, durationUnit: 'DAYS',
  startRule: 'ON_APPROVAL', payoutTiming: 'AT_MATURITY', principalRule: 'WITH_LAST_PROFIT',
  totalCapacity: '100000.00', perInvestorLimit: '1000.00', allowedCountries: ['MY'],
  planTerms: 'Plan terms text for the test plan.', riskDisclosure: 'Risk disclosure text for the test plan.', ...over,
});

/** Opens real-money mode the proper way: all legal documents approved and the switch on (rule 9). */
export async function openMoney(prisma: PrismaService) {
  for (const type of ['COMPANY_REGISTRATION', 'LEGAL_OPINION', 'LICENCE_OR_EXEMPTION', 'PROFIT_SOURCE_EXPLANATION', 'INVESTOR_AGREEMENT', 'KYC_AML_PROCEDURE', 'COMPANY_BANK_ACCOUNT']) {
    await prisma.complianceDocument.create({ data: { type, fileKey: 'x', status: 'APPROVED' } });
  }
  await prisma.setting.upsert({ where: { key: 'system.realMoneyMode' }, update: { value: true }, create: { key: 'system.realMoneyMode', value: true } });
}

export const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');

/** A second (or third...) approved investor with a token. */
export async function addInvestor(prisma: PrismaService, http: () => any, email: string, phone: string) {
  const pw = (await prisma.user.findUniqueOrThrow({ where: { email: 'inv@example.com' } })).passwordHash;
  const u = await prisma.user.create({
    data: { email, phone, passwordHash: pw, role: 'INVESTOR', emailVerifiedAt: new Date(), investor: { create: { fullName: email, country: 'MY', kycStatus: 'APPROVED' } } },
    include: { investor: true },
  });
  return { token: await loginAs(http, email, STRONG), userId: u.id, investorId: u.investor!.id };
}

/** Puts money in a wallet the same way an approved deposit does. */
export async function fundWallet(app: any, userId: string, amount: string) {
  const { LedgerService } = await import('../src/ledger/ledger.service');
  const { toSen } = await import('@datainvest/shared');
  const ledger = app.get(LedgerService);
  const a = toSen(amount);
  await ledger.post({
    type: 'DEPOSIT_APPROVED', idempotencyKey: `test-fund:${userId}:${Math.random()}`,
    moves: [{ from: { type: 'EXTERNAL' }, to: { type: 'INVESTOR_MONEY_BANK' }, amount: a }, { from: { type: 'EXTERNAL' }, to: { type: 'INVESTOR_AVAILABLE', userId }, amount: a }],
  });
}
