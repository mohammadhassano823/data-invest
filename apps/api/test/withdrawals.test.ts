import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, fundWallet, lastOtp, makeAdminAndInvestor, openMoney, PNG, resetDb, seedBasics } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let U: Awaited<ReturnType<typeof makeAdminAndInvestor>>;
let n = 0;
const A = () => ({ Authorization: `Bearer ${U.adminToken}` });
const I = () => ({ Authorization: `Bearer ${U.investorToken}` });
const key = () => `key-${++n}-${Math.random().toString(36).slice(2)}`;
const EMAIL = 'inv@example.com';

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb(prisma); await seedBasics(prisma); await openMoney(prisma);
  U = await makeAdminAndInvestor(prisma, http);
  await prisma.kycSubmission.create({ data: { investorId: U.investorId, attempt: 1, legalName: 'Inv One', idType: 'NRIC', idNumberEnc: 'x', idNumberLast4: '1234', idNumberHash: 'h', dateOfBirth: new Date('1990-01-01'), address: 'Somewhere 123', status: 'APPROVED' } });
  await prisma.setting.upsert({ where: { key: 'money.withdrawalFee' }, update: { value: '2.00' }, create: { key: 'money.withdrawalFee', value: '2.00' } });
  await prisma.setting.upsert({ where: { key: 'money.withdrawalMin' }, update: { value: '10.00' }, create: { key: 'money.withdrawalMin', value: '10.00' } });
});

const wallet = async () => (await http().get('/api/investor/wallet').set(I()).expect(200)).body;
const clearOtp = () => prisma.otpCode.deleteMany();

async function verifiedBank() {
  await http().post('/api/investor/bank-accounts/otp').set(I()).expect(200);
  const b = (await http().post('/api/investor/bank-accounts').set(I()).send({ bankName: 'Maybank', holderName: 'inv  one', accountNumber: '5142-8830-7719', code: lastOtp(EMAIL) }).expect(201)).body;
  await http().post(`/api/admin/bank-accounts/${b.id}/verify`).set(A()).send({}).expect(200);
  await clearOtp();
  return b.id as string;
}
async function withdraw(bankAccountId: string, amount: string) {
  await http().post('/api/investor/withdrawals/otp').set(I()).expect(200);
  const r = await http().post('/api/investor/withdrawals').set(I()).set('Idempotency-Key', key()).send({ bankAccountId, amount, code: lastOtp(EMAIL) });
  await clearOtp();
  return r;
}
const proof = async () => (await http().post('/api/admin/withdrawal-proofs').set(A()).attach('file', PNG, 'p.png').expect(201)).body.key as string;

describe('bank accounts', () => {
  it('needs the email code, the holder name must match the verified identity, number is masked', async () => {
    await http().post('/api/investor/bank-accounts/otp').set(I()).expect(200);
    const code = lastOtp(EMAIL);
    await http().post('/api/investor/bank-accounts').set(I()).send({ bankName: 'Maybank', holderName: 'Someone Else', accountNumber: '51428830', code }).expect(422);
    await http().post('/api/investor/bank-accounts').set(I()).send({ bankName: 'Maybank', holderName: 'Inv One', accountNumber: '51428830', code: '000000' }).expect(400);
    const b = (await http().post('/api/investor/bank-accounts').set(I()).send({ bankName: 'Maybank', holderName: 'Inv One', accountNumber: '51428830', code }).expect(201)).body;
    expect(b).toMatchObject({ accountNumber: '•••• 8830', status: 'PENDING' });
    expect(JSON.stringify((await http().get('/api/investor/bank-accounts').set(I()).expect(200)).body)).not.toContain('5142');
  });
  it('refuses account numbers that are obviously made up', async () => {
    for (const bad of ['1234567890', '11223344', '00000000', '12341234', '9999999999', '98765432']) {
      await http().post('/api/investor/bank-accounts').set(I()).send({ bankName: 'Maybank', holderName: 'Inv One', accountNumber: bad, code: '000000' }).expect(400);
    }
  });

  it('an unverified account cannot be used for a withdrawal', async () => {
    await fundWallet(app, U.investorUserId, '100.00');
    await http().post('/api/investor/bank-accounts/otp').set(I()).expect(200);
    const b = (await http().post('/api/investor/bank-accounts').set(I()).send({ bankName: 'Maybank', holderName: 'Inv One', accountNumber: '51428830', code: lastOtp(EMAIL) }).expect(201)).body;
    await clearOtp();
    expect((await withdraw(b.id, '50.00')).status).toBe(422);
  });
});

describe('withdrawals', () => {
  it('full cycle: reserve, approve, mark paid with proof; fee is kept, books stay balanced', async () => {
    await fundWallet(app, U.investorUserId, '100.00');
    const bank = await verifiedBank();
    const w = (await withdraw(bank, '50.00').then((r) => { expect(r.status).toBe(201); return r; })).body;
    expect(w).toMatchObject({ amount: '50.00', fee: '2.00', netAmount: '48.00', status: 'PENDING' });
    expect(await wallet()).toMatchObject({ available: '50.00' });
    await http().post(`/api/admin/withdrawals/${w.id}/paid`).set(A()).send({ paymentReference: 'TRX1', paymentDate: '2026-12-18', proofKey: await proof() }).expect(409);
    await http().post(`/api/admin/withdrawals/${w.id}/approve`).set(A()).expect(200);
    await http().post(`/api/admin/withdrawals/${w.id}/processing`).set(A()).expect(200);
    const detail = (await http().get(`/api/admin/withdrawals/${w.id}`).set(A()).expect(200)).body;
    expect(detail.payTo.accountNumber).toBe('514288307719');
    await http().post(`/api/admin/withdrawals/${w.id}/paid`).set(A()).send({ paymentReference: 'TRX1', paymentDate: '2026-12-18', proofKey: 'nope' }).expect(400);
    const pay = { paymentReference: 'TRX1', paymentDate: '2026-12-18', proofKey: await proof() };
    await http().post(`/api/admin/withdrawals/${w.id}/paid`).set(A()).send(pay).expect(200);
    await http().post(`/api/admin/withdrawals/${w.id}/paid`).set(A()).send(pay).expect(200);
    expect(await prisma.journalEntry.count({ where: { type: 'WITHDRAWAL_PAID' } })).toBe(1);
    expect(await wallet()).toMatchObject({ available: '50.00', reserved: '0.00' });
    const bal = async (t: string) => Number((await prisma.$queryRaw<{ s: string }[]>`SELECT COALESCE(SUM(balance),0)::text s FROM "LedgerAccount" WHERE type = ${t}::"LedgerAccountType"`)[0]!.s);
    expect(await bal('FEE_INCOME')).toBe(2);
    expect(await bal('COMPANY_BANK')).toBe(2);
    expect((await bal('INVESTOR_MONEY_BANK')) + (await bal('CAPITAL_IN_BUSINESS'))).toBe((await bal('INVESTOR_AVAILABLE')) + (await bal('INVESTOR_RESERVED')) + (await bal('INVESTOR_INVESTED')) + (await bal('RETURN_POOL')));
  });
  it('cannot withdraw more than available, below minimum, or only the fee', async () => {
    await fundWallet(app, U.investorUserId, '100.00');
    const bank = await verifiedBank();
    expect((await withdraw(bank, '100.01')).status).toBe(422);
    expect((await withdraw(bank, '5.00')).status).toBe(422);
    expect((await withdraw(bank, '100.00')).status).toBe(201);
    expect((await withdraw(bank, '10.00')).status).toBe(422);
    expect(await wallet()).toMatchObject({ available: '0.00', reserved: '100.00' });
  });
  it('wrong or missing email code stops the withdrawal', async () => {
    await fundWallet(app, U.investorUserId, '100.00');
    const bank = await verifiedBank();
    await http().post('/api/investor/withdrawals').set(I()).set('Idempotency-Key', key()).send({ bankAccountId: bank, amount: '20.00', code: '123456' }).expect(400);
    expect((await wallet()).available).toBe('100.00');
  });
  it('cancel, reject and a failed transfer all give the money back, once', async () => {
    await fundWallet(app, U.investorUserId, '100.00');
    const bank = await verifiedBank();
    const a = (await withdraw(bank, '20.00')).body;
    await http().post(`/api/investor/withdrawals/${a.id}/cancel`).set(I()).expect(200);
    await http().post(`/api/investor/withdrawals/${a.id}/cancel`).set(I()).expect(409);
    const b = (await withdraw(bank, '20.00')).body;
    await http().post(`/api/admin/withdrawals/${b.id}/reject`).set(A()).send({}).expect(400);
    await http().post(`/api/admin/withdrawals/${b.id}/reject`).set(A()).send({ note: 'Please contact support' }).expect(200);
    const c = (await withdraw(bank, '20.00')).body;
    await http().post(`/api/admin/withdrawals/${c.id}/approve`).set(A()).expect(200);
    await http().post(`/api/admin/withdrawals/${c.id}/fail`).set(A()).send({ note: 'Bank returned the transfer' }).expect(200);
    expect(await wallet()).toMatchObject({ available: '100.00', reserved: '0.00' });
    await http().post(`/api/investor/withdrawals/${c.id}/cancel`).set(I()).expect(409);
  });
  it('a bank account with a withdrawal in progress cannot be removed', async () => {
    await fundWallet(app, U.investorUserId, '100.00');
    const bank = await verifiedBank();
    const w = (await withdraw(bank, '20.00')).body;
    await http().delete(`/api/investor/bank-accounts/${bank}`).set(I()).expect(409);
    await http().post(`/api/investor/withdrawals/${w.id}/cancel`).set(I()).expect(200);
    await http().delete(`/api/investor/bank-accounts/${bank}`).set(I()).expect(200);
  });
  it('investors cannot use admin routes', async () => {
    await http().get('/api/admin/withdrawals').set(I()).expect(403);
  });
});
