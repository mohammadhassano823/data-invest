import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, makeAdminAndInvestor, openMoney, PNG, resetDb, seedBasics } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let U: Awaited<ReturnType<typeof makeAdminAndInvestor>>;
let methodId = '';
let n = 0;
const A = () => ({ Authorization: `Bearer ${U.adminToken}` });
const I = () => ({ Authorization: `Bearer ${U.investorToken}` });
const key = () => `key-${++n}-${Math.random().toString(36).slice(2)}`;

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb(prisma);
  await seedBasics(prisma);
  await openMoney(prisma);
  U = await makeAdminAndInvestor(prisma, http);
  const m = await prisma.paymentMethod.create({ data: { name: 'Bank transfer', bankName: 'Test Bank', accountName: 'DataInvest Sdn Bhd', accountNumber: '1234567890', instructions: 'Transfer and upload the receipt.', minAmount: '10.00', maxAmount: '10000.00', enabled: true } });
  methodId = m.id;
});

async function newDeposit(amount = '100.00') {
  return (await http().post('/api/investor/deposits').set(I()).set('Idempotency-Key', key()).send({ methodId, amount }).expect(201)).body;
}
async function underReview(amount = '100.00', bankReference = 'BANKREF1') {
  const d = await newDeposit(amount);
  const up = (await http().post('/api/investor/receipts').set(I()).attach('file', PNG, 'receipt.png').expect(201)).body;
  await http().post(`/api/investor/deposits/${d.id}/receipt`).set(I()).set('Idempotency-Key', key())
    .send({ bankReference, transferDate: '2026-12-15', receiptKey: up.key }).expect(200);
  return d.id as string;
}
const wallet = async () => (await http().get('/api/investor/wallet').set(I()).expect(200)).body;

describe('deposits and wallet', () => {
  it('full flow: request, receipt, admin approves, wallet is credited once', async () => {
    const d = await newDeposit('250.00');
    expect(d).toMatchObject({ status: 'PENDING', amount: '250.00' });
    expect(d.reference).toMatch(/^DEP-\d{8}-\d{6}$/);
    expect(d.method.accountNumber).toBe('1234567890');

    const id = await underReview('250.00');
    expect((await http().get(`/api/investor/deposits/${id}`).set(I()).expect(200)).body.status).toBe('UNDER_REVIEW');
    expect(await wallet()).toMatchObject({ available: '0.00' });

    await http().post(`/api/admin/deposits/${id}/approve`).set(A()).send({}).expect(200);
    expect(await wallet()).toMatchObject({ available: '250.00', reserved: '0.00', invested: '0.00' });
    const hist = (await http().get('/api/investor/wallet/history').set(I()).expect(200)).body;
    expect(hist.items[0]).toMatchObject({ type: 'DEPOSIT_APPROVED', direction: 'IN', amount: '250.00', balanceAfter: '250.00' });
  });

  it('approving twice (two admins or two tabs) credits only once', async () => {
    const id = await underReview('100.00');
    const [a, b] = await Promise.all([
      http().post(`/api/admin/deposits/${id}/approve`).set(A()).send({}),
      http().post(`/api/admin/deposits/${id}/approve`).set(A()).send({}),
    ]);
    expect([a.status, b.status].every((s) => s === 200 || s === 409)).toBe(true);
    expect(await wallet()).toMatchObject({ available: '100.00' });
    await http().post(`/api/admin/deposits/${id}/approve`).set(A()).send({}).expect(200);
    expect(await wallet()).toMatchObject({ available: '100.00' });
    expect(await prisma.journalEntry.count({ where: { type: 'DEPOSIT_APPROVED' } })).toBe(1);
  });

  it('a rejection needs a reason, adds no money, and the investor sees the reason', async () => {
    const id = await underReview();
    await http().post(`/api/admin/deposits/${id}/reject`).set(A()).send({}).expect(400);
    await http().post(`/api/admin/deposits/${id}/reject`).set(A()).send({ note: 'Amount received was RM 90' }).expect(200);
    expect(await wallet()).toMatchObject({ available: '0.00' });
    expect((await http().get(`/api/investor/deposits/${id}`).set(I()).expect(200)).body).toMatchObject({ status: 'REJECTED', decisionNote: 'Amount received was RM 90' });
    await http().post(`/api/admin/deposits/${id}/approve`).set(A()).send({}).expect(409);
  });

  it('the amount must fit the payment method limits', async () => {
    const r = await http().post('/api/investor/deposits').set(I()).set('Idempotency-Key', key()).send({ methodId, amount: '5.00' }).expect(422);
    expect(r.body.code).toBe('AMOUNT_OUT_OF_RANGE');
  });

  it('only a pending deposit can be cancelled; one under review cannot', async () => {
    const d = await newDeposit();
    await http().post(`/api/investor/deposits/${d.id}/cancel`).set(I()).expect(200);
    const id = await underReview();
    await http().post(`/api/investor/deposits/${id}/cancel`).set(I()).expect(409);
  });

  it('a repeated bank reference gives the admin a warning', async () => {
    await underReview('100.00', 'SAMEREF');
    await underReview('120.00', 'SAMEREF');
    const list = (await http().get('/api/admin/deposits').set(A()).expect(200)).body;
    expect(list.filter((d: { repeatedBankReference: boolean }) => d.repeatedBankReference)).toHaveLength(2);
  });

  it('another investor sees "not found" for my deposit', async () => {
    const id = await underReview();
    const other = await prisma.user.create({ data: { email: 'other@example.com', phone: '+60199999999', passwordHash: (await prisma.user.findUniqueOrThrow({ where: { email: 'inv@example.com' } })).passwordHash, role: 'INVESTOR', emailVerifiedAt: new Date(), investor: { create: { fullName: 'Other', country: 'MY', kycStatus: 'APPROVED' } } } });
    void other;
    const login = await http().post('/api/auth/login').send({ email: 'other@example.com', password: 'Strong-Pass-Number-1' });
    const token = login.body.accessToken ?? (await http().post('/api/auth/login/verify-otp').send({ email: 'other@example.com', code: (await import('./helpers')).lastOtp('other@example.com') })).body.accessToken;
    await http().get(`/api/investor/deposits/${id}`).set('Authorization', `Bearer ${token}`).expect(404);
  });

  it('needs approved KYC, an active account and an open real-money mode', async () => {
    await prisma.investor.update({ where: { id: U.investorId }, data: { kycStatus: 'UNDER_REVIEW' } });
    let r = await http().post('/api/investor/deposits').set(I()).set('Idempotency-Key', key()).send({ methodId, amount: '100.00' }).expect(403);
    expect(r.body.code).toBe('KYC_REQUIRED');
    await prisma.investor.update({ where: { id: U.investorId }, data: { kycStatus: 'APPROVED' } });
    await prisma.setting.update({ where: { key: 'system.realMoneyMode' }, data: { value: false } });
    r = await http().post('/api/investor/deposits').set(I()).set('Idempotency-Key', key()).send({ methodId, amount: '100.00' }).expect(503);
    expect(r.body.code).toBe('REAL_MONEY_OFF');
  });

  it('the same Idempotency-Key creates only one deposit', async () => {
    const k = key();
    const a = await http().post('/api/investor/deposits').set(I()).set('Idempotency-Key', k).send({ methodId, amount: '100.00' }).expect(201);
    const b = await http().post('/api/investor/deposits').set(I()).set('Idempotency-Key', k).send({ methodId, amount: '100.00' }).expect(201);
    expect(b.body.id).toBe(a.body.id);
    expect(await prisma.deposit.count()).toBe(1);
  });
});
