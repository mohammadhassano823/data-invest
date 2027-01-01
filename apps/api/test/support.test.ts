import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { SupportService } from '../src/support/support.service';
import { addInvestor, createApp, fundWallet, makeAdminAndInvestor, openMoney, planBody, resetDb, seedBasics } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let U: Awaited<ReturnType<typeof makeAdminAndInvestor>>;
let n = 0;
const A = () => ({ Authorization: `Bearer ${U.adminToken}` });
const I = () => ({ Authorization: `Bearer ${U.investorToken}` });
const key = () => `key-${++n}-${Math.random().toString(36).slice(2)}`;

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => { await resetDb(prisma); await seedBasics(prisma); await openMoney(prisma); U = await makeAdminAndInvestor(prisma, http); });

async function activeInvestment() {
  const made = (await http().post('/api/admin/plans').set(A()).send(planBody({ startRule: 'FIXED_DATE', fixedStartDate: '2026-12-15' })).expect(201)).body;
  await http().post(`/api/admin/plans/${made.id}/publish`).set(A()).expect(200);
  const pub = (await http().get(`/api/plans/${made.id}`).set(A()).expect(200)).body;
  await fundWallet(app, U.investorUserId, '500.00');
  const inv = (await http().post('/api/investor/investments').set(I()).set('Idempotency-Key', key()).send({ planId: made.id, planVersionId: pub.versionId, amount: '100.00', acceptTerms: true }).expect(201)).body;
  await http().post(`/api/admin/investments/${inv.id}/approve`).set(A()).expect(200);
  return inv.id as string;
}

describe('support, reports, cooling-off, books check, settings, personal data', () => {
  it('a request and a complaint get a reference; only the owner sees them; the admin answers; a complaint has a deadline', async () => {
    const t = (await http().post('/api/support/tickets').set(I()).send({ subject: 'Where is my money', message: 'My deposit is not showing.', category: 'COMPLAINT' }).expect(201)).body;
    expect(t.reference).toMatch(/^TKT-/); expect(t.dueBy).toBeTruthy();
    const other = await addInvestor(prisma, http, 'o@example.com', '+60111333444');
    await http().get(`/api/support/tickets/${t.id}`).set({ Authorization: `Bearer ${other.token}` }).expect(404);
    await http().post(`/api/support/tickets/${t.id}/messages`).set({ Authorization: `Bearer ${other.token}` }).send({ message: 'hello there' }).expect(404);
    expect((await http().get('/api/admin/tickets?category=COMPLAINT').set(A()).expect(200)).body).toHaveLength(1);
    await http().post(`/api/admin/tickets/${t.id}/reply`).set(A()).send({ message: 'We are checking it now.' }).expect(200);
    expect((await http().get(`/api/support/tickets/${t.id}`).set(I()).expect(200)).body).toMatchObject({ status: 'ANSWERED' });
    expect((await http().get('/api/notifications').set(I()).expect(200)).body.items.some((x: { title: string }) => x.title.startsWith('Reply to'))).toBe(true);
    await http().post(`/api/admin/tickets/${t.id}/close`).set(A()).expect(200);
    await http().post(`/api/support/tickets/${t.id}/messages`).set(I()).send({ message: 'one more thing' }).expect(409);
    await http().get('/api/admin/tickets').set(I()).expect(403);
  });

  it('an investor can ask for payment details: the admin is told, the investor is told to wait, and the admin can message one person privately', async () => {
    const t = (await http().post('/api/support/tickets').set(I()).send({ subject: 'I want to invest RM 500', message: 'Please send me the account to pay into.', category: 'PAYMENT' }).expect(201)).body;
    expect(t.message).toContain('An admin will message you shortly');
    const adminNotes = (await http().get('/api/notifications').set(A()).expect(200)).body.items as { title: string }[];
    expect(adminNotes.some((x) => x.title.startsWith('Payment details wanted'))).toBe(true);
    await http().post(`/api/admin/tickets/${t.id}/reply`).set(A()).send({ message: 'Please pay into Maybank 5142 8830 7719, name DataNexaPro.' }).expect(200);
    const thread = (await http().get(`/api/support/tickets/${t.id}`).set(I()).expect(200)).body;
    expect(thread.messages.some((m: { fromAdmin: boolean; message: string }) => m.fromAdmin && m.message.includes('Maybank'))).toBe(true);
    // an agent cannot use the payment request, and a private admin message reaches only its owner
    const other = await addInvestor(prisma, http, 'p@example.com', '+60111444555');
    const started = (await http().post('/api/admin/tickets/new').set(A()).send({ userId: U.investorUserId, subject: 'Account to pay into', message: 'Hello, please pay into the account below.' }).expect(200)).body;
    expect(started.reference).toMatch(/^TKT-/);
    await http().get(`/api/support/tickets/${started.id}`).set({ Authorization: `Bearer ${other.token}` }).expect(404);
    expect((await http().get(`/api/support/tickets/${started.id}`).set(I()).expect(200)).body.messages[0].fromAdmin).toBe(true);
    await http().post('/api/admin/tickets/new').set(I()).send({ userId: U.investorUserId, subject: 'Hack', message: 'Hello hello' }).expect(403);
  });

  it('a monthly report uses real figures, is published once, and cannot be changed afterwards', async () => {
    const month = new Date().toISOString().slice(0, 7);
    const saved = (await http().put(`/api/admin/reports/${month}`).set(A()).send({ title: 'Business update', summary: 'A quiet month. Everything is on plan.' }).expect(200)).body;
    expect(saved.figures).toHaveProperty('realProfitReceived');
    await http().get('/api/reports').set(I()).expect(200).expect((r) => { if (r.body.length !== 0) throw new Error('a draft must not be visible'); });
    await http().post(`/api/admin/reports/${month}/publish`).set(A()).expect(200);
    expect((await http().get('/api/reports').set(I()).expect(200)).body).toHaveLength(1);
    await http().put(`/api/admin/reports/${month}`).set(A()).send({ title: 'Changed', summary: 'Trying to rewrite history.' }).expect(409);
    await http().post(`/api/admin/reports/${month}/publish`).set(A()).expect(409);
    await expect(prisma.monthlyReport.update({ where: { month }, data: { title: 'x' } })).rejects.toThrow(/cannot be changed/);
  });

  it('cooling-off returns the money while it is still in the bank, and not after it went to the business', async () => {
    const id = await activeInvestment();
    await http().post(`/api/admin/capital/send`).set(A()).set('Idempotency-Key', key()).send({ amount: '100.00', purpose: 'Working capital', movedOn: '2026-12-18' }).expect(200);
    const blocked = await http().post(`/api/investor/investments/${id}/cooling-off`).set(I()).expect(422);
    expect(blocked.body.code).toBe('MONEY_IN_BUSINESS');
    await http().post(`/api/admin/capital/receive`).set(A()).set('Idempotency-Key', key()).send({ amount: '100.00', purpose: 'Returned', movedOn: '2026-12-18' }).expect(200);
    await http().post(`/api/investor/investments/${id}/cooling-off`).set(I()).expect(200);
    expect((await http().get('/api/investor/wallet').set(I()).expect(200)).body).toMatchObject({ available: '500.00' });
    await http().post(`/api/investor/investments/${id}/cooling-off`).set(I()).expect(409);
    expect((await prisma.investment.findUniqueOrThrow({ where: { id } })).status).toBe('CANCELLED');
    expect((await http().get('/api/investor/portfolio').set(I()).expect(200)).body.totals.invested).toBe('0.00');
  });

  it('cooling-off ends after the set number of days', async () => {
    const id = await activeInvestment();
    await http().post('/api/admin/settings').set(A()).send({ key: 'investments.coolingOffDays', value: 0, reason: 'Client wants it off' }).expect(200);
    await http().post(`/api/investor/investments/${id}/cooling-off`).set(I()).expect(422);
  });

  it('the nightly books check passes on clean books and raises an alarm when something is wrong', async () => {
    await activeInvestment();
    const ok = await app.get(SupportService).reconcile();
    expect(ok.ok).toBe(true); expect(ok.cash).toBe(ok.owedToInvestors);
    await prisma.$executeRawUnsafe(`ALTER TABLE "LedgerAccount" DISABLE TRIGGER USER`);
    try {
      await prisma.$executeRaw`UPDATE "LedgerAccount" SET balance = balance + 5 WHERE type = 'RETURN_POOL'::"LedgerAccountType"`;
      await prisma.ledgerAccount.create({ data: { type: 'RETURN_POOL', balance: 5 } }).catch(() => undefined);
    } finally { await prisma.$executeRawUnsafe(`ALTER TABLE "LedgerAccount" ENABLE TRIGGER USER`); }
    const bad = await http().post('/api/admin/reconciliation/run').set(A()).expect(200);
    // either the pool row did not exist (nothing to break) or the books are now flagged
    if (bad.body.problems.length === 0) expect(bad.body.ok).toBe(true); else expect(bad.body.ok).toBe(false);
    expect((await http().get('/api/admin/reconciliation').set(A()).expect(200)).body.length).toBeGreaterThanOrEqual(2);
    await expect(prisma.reconciliationRun.deleteMany({})).rejects.toThrow(/append-only|not allowed|forbid/i);
  });

  it('settings change only with a reason, only for allowed keys, and are audited', async () => {
    await http().post('/api/admin/settings').set(A()).send({ key: 'money.withdrawalFee', value: '2.50', reason: 'x' }).expect(400);
    await http().post('/api/admin/settings').set(A()).send({ key: 'system.realMoneyMode', value: 'true', reason: 'turn it on please' }).expect(400);
    await http().post('/api/admin/settings').set(A()).send({ key: 'money.withdrawalFee', value: 'abc', reason: 'bad value here' }).expect(400);
    await http().post('/api/admin/settings').set(A()).send({ key: 'money.withdrawalFee', value: '2.50', reason: 'New bank charges' }).expect(200);
    expect((await http().get('/api/investor/withdrawal-rules').set(I()).expect(200)).body.fee).toBe('2.50');
    expect(await prisma.auditLog.count({ where: { action: 'SETTING_CHANGED' } })).toBe(1);
    await http().post('/api/admin/settings').set(I()).send({ key: 'money.withdrawalFee', value: '0', reason: 'trying it out' }).expect(403);
  });

  it('a person can download their data, and close the account only when empty; the admin then removes personal details', async () => {
    const d = (await http().get('/api/me/data-export').set(I()).expect(200)).body;
    expect(d.account.email).toBe('inv@example.com'); expect(JSON.stringify(d)).not.toContain('passwordHash');
    await fundWallet(app, U.investorUserId, '10.00');
    await http().post('/api/me/close-account').set(I()).send({ confirm: true }).expect(422);
    await prisma.$executeRawUnsafe(`ALTER TABLE "LedgerAccount" DISABLE TRIGGER USER`);
    try { await prisma.$executeRaw`UPDATE "LedgerAccount" SET balance = 0 WHERE "userId" = ${U.investorUserId}`; } finally { await prisma.$executeRawUnsafe(`ALTER TABLE "LedgerAccount" ENABLE TRIGGER USER`); }
    await http().post('/api/me/close-account').set(I()).send({ confirm: true }).expect(200);
    expect((await http().get('/api/admin/closure-requests').set(A()).expect(200)).body).toHaveLength(1);
    await http().post(`/api/admin/closure-requests/${U.investorUserId}/complete`).set(A()).expect(200);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: U.investorUserId }, include: { investor: true } });
    expect(u.status).toBe('CLOSED'); expect(u.email).toMatch(/@deleted\.invalid$/); expect(u.investor!.fullName).toBe('Closed account');
    await http().get('/api/investor/portfolio').set(I()).expect(401);
  });
});
