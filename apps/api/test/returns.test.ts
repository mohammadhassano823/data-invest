import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { InvestmentsService } from '../src/investments/investments.service';
import { LedgerService } from '../src/ledger/ledger.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, fundWallet, makeAdminAndInvestor, openMoney, planBody, PNG, resetDb, seedBasics } from './helpers';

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
beforeEach(async () => {
  await resetDb(prisma);
  await seedBasics(prisma);
  await openMoney(prisma);
  U = await makeAdminAndInvestor(prisma, http);
});

const wallet = async () => (await http().get('/api/investor/wallet').set(I()).expect(200)).body;
const proof = async () => (await http().post('/api/admin/proofs').set(A()).attach('file', PNG, 'statement.png').expect(201)).body.key as string;
const receipt = async (amount: string) =>
  (await http().post('/api/admin/profit-receipts').set(A()).set('Idempotency-Key', key())
    .send({ source: 'BUSINESS_ACTIVITY', description: 'January business income', amount, receivedOn: '2027-01-10'.replace('2027', '2026'), proofKey: await proof() }).expect(201)).body;

/** One active RM 100 investment that is due: the client's example, already matured. */
async function dueInvestment() {
  const p = (await http().post('/api/admin/plans').set(A()).send(planBody({ startRule: 'FIXED_DATE', fixedStartDate: '2026-12-15' })).expect(201)).body;
  await http().post(`/api/admin/plans/${p.id}/publish`).set(A()).expect(200);
  const pub = (await http().get(`/api/plans/${p.id}`).set(A()).expect(200)).body;
  await fundWallet(app, U.investorUserId, '500.00');
  const inv = (await http().post('/api/investor/investments').set(I()).set('Idempotency-Key', key()).send({ planId: p.id, planVersionId: pub.versionId, amount: '100.00', acceptTerms: true }).expect(201)).body;
  await http().post(`/api/admin/investments/${inv.id}/approve`).set(A()).expect(200);
  await app.get(InvestmentsService).runDaily('2027-01-12');
  const ret = (await prisma.returnSchedule.findFirstOrThrow({ where: { investmentId: inv.id } }));
  return { invId: inv.id as string, retId: ret.id };
}

/** Money safety: investor cash (bank + capital in business) always equals what is owed to investors. */
async function assertBalanced() {
  const sum = async (type: string) => {
    const r = await prisma.$queryRaw<{ s: string }[]>`SELECT COALESCE(SUM(balance),0)::text AS s FROM "LedgerAccount" WHERE type = ${type}::"LedgerAccountType"`;
    return Number(r[0]!.s);
  };
  const cash = (await sum('INVESTOR_MONEY_BANK')) + (await sum('CAPITAL_IN_BUSINESS'));
  const owed = (await sum('INVESTOR_AVAILABLE')) + (await sum('INVESTOR_RESERVED')) + (await sum('INVESTOR_INVESTED')) + (await sum('RETURN_POOL'));
  expect(cash).toBeCloseTo(owed, 2);
}

describe('profit, returns and settlement', () => {
  it('the whole journey: invest, mature, record profit with proof, allocate, approve, pay', async () => {
    const { invId, retId } = await dueInvestment();
    expect((await http().get(`/api/admin/returns/${retId}`).set(A()).expect(200)).body).toMatchObject({ status: 'DUE', profit: '80.00', principal: '100.00', profitStillNeeded: '80.00' });

    // Nothing can be paid before real profit is recorded and allocated.
    await http().post(`/api/admin/returns/${retId}/approve`).set(A()).expect(409);
    await http().post(`/api/admin/returns/${retId}/pay`).set(A()).expect(409);

    const r = await receipt('80.00');
    expect(r).toMatchObject({ amount: '80.00', allocated: '0.00', remaining: '80.00' });
    await assertBalanced();

    const done = (await http().post(`/api/admin/returns/${retId}/allocate`).set(A()).send({ receiptId: r.id, amount: '80.00' }).expect(200)).body;
    expect(done).toMatchObject({ status: 'REALIZED', allocated: '80.00', profitStillNeeded: '0.00' });
    await http().post(`/api/admin/returns/${retId}/approve`).set(A()).expect(200);
    await http().post(`/api/admin/returns/${retId}/pay`).set(A()).expect(200);
    await http().post(`/api/admin/returns/${retId}/pay`).set(A()).expect(200); // same click twice: still one payment

    expect(await wallet()).toMatchObject({ available: '580.00', reserved: '0.00', invested: '0.00' });
    expect((await http().get(`/api/investor/investments/${invId}`).set(I()).expect(200)).body.status).toBe('COMPLETED');
    expect(await prisma.journalEntry.count({ where: { type: 'RETURN_PAID' } })).toBe(1);
    expect((await http().get('/api/admin/capital').set(A()).expect(200)).body.returnPool).toBe('0.00');
    await assertBalanced();
  });

  it('profit cannot be allocated beyond what was received or beyond what the return needs', async () => {
    const { retId } = await dueInvestment();
    const small = await receipt('50.00');
    expect((await http().post(`/api/admin/returns/${retId}/allocate`).set(A()).send({ receiptId: small.id, amount: '60.00' }).expect(422)).body.code).toBe('RECEIPT_TOO_SMALL');
    const big = await receipt('500.00');
    expect((await http().post(`/api/admin/returns/${retId}/allocate`).set(A()).send({ receiptId: big.id, amount: '80.01' }).expect(422)).body.code).toBe('OVER_ALLOCATION');
    // Even a direct database write cannot over-allocate (rule 8).
    await expect(prisma.profitAllocation.create({ data: { receiptId: small.id, returnId: retId, amount: '50.01', createdById: U.adminId } })).rejects.toThrow(/exceeds the profit received/);
  });

  it('two part-payments from two receipts add up to the full profit', async () => {
    const { retId } = await dueInvestment();
    const a = await receipt('30.00');
    const b = await receipt('50.00');
    expect((await http().post(`/api/admin/returns/${retId}/allocate`).set(A()).send({ receiptId: a.id, amount: '30.00' }).expect(200)).body.status).toBe('DUE');
    expect((await http().post(`/api/admin/returns/${retId}/allocate`).set(A()).send({ receiptId: b.id, amount: '50.00' }).expect(200)).body.status).toBe('REALIZED');
  });

  it('a profit record needs proof and a real date', async () => {
    await http().post('/api/admin/profit-receipts').set(A()).set('Idempotency-Key', key())
      .send({ source: 'BUSINESS_ACTIVITY', description: 'January business income', amount: '80.00', receivedOn: '2026-12-01', proofKey: 'whatever' }).expect(400);
    await http().post('/api/admin/profit-receipts').set(A()).set('Idempotency-Key', key())
      .send({ source: 'BUSINESS_ACTIVITY', description: 'January business income', amount: '80.00', receivedOn: '2099-01-01', proofKey: await proof() }).expect(400);
  });

  it('a return can be put on hold with a reason, then paid once the profit arrives', async () => {
    const { retId } = await dueInvestment();
    await http().post(`/api/admin/returns/${retId}/hold`).set(A()).send({}).expect(400);
    expect((await http().post(`/api/admin/returns/${retId}/hold`).set(A()).send({ reason: 'Waiting for the business payment' }).expect(200)).body).toMatchObject({ status: 'ON_HOLD', holdReason: 'Waiting for the business payment' });
    const r = await receipt('80.00');
    expect((await http().post(`/api/admin/returns/${retId}/allocate`).set(A()).send({ receiptId: r.id, amount: '80.00' }).expect(200)).body.status).toBe('REALIZED');
  });

  it('capital sent to the business cannot exceed the invested principal, and must come back before it is withdrawn', async () => {
    await dueInvestment(); // RM 100 invested
    const body = (amount: string) => ({ amount, purpose: 'Equipment for the data centre', movedOn: '2026-12-16' });
    expect((await http().post('/api/admin/capital/send').set(A()).set('Idempotency-Key', key()).send(body('100.01')).expect(422)).body.code).toBe('CAPITAL_LIMIT');
    await http().post('/api/admin/capital/send').set(A()).set('Idempotency-Key', key()).send(body('100.00')).expect(200);
    const s = (await http().get('/api/admin/capital').set(A()).expect(200)).body;
    expect(s).toMatchObject({ investedPrincipal: '100.00', capitalInBusiness: '100.00' });
    await assertBalanced();
    // The cash is out in the business, so the bank cannot pay it out until it comes back.
    const ledger = app.get(LedgerService);
    await expect(ledger.post({ type: 'WITHDRAWAL_PAID', idempotencyKey: 'x', moves: [{ from: { type: 'INVESTOR_MONEY_BANK' }, to: { type: 'EXTERNAL' }, amount: 50000n }] })).rejects.toThrow();
    await http().post('/api/admin/capital/receive').set(A()).set('Idempotency-Key', key()).send(body('100.00')).expect(200);
    expect((await http().get('/api/admin/capital').set(A()).expect(200)).body.capitalInBusiness).toBe('0.00');
    await assertBalanced();
  });

  it('only the Super Admin can do any of this', async () => {
    for (const path of ['/api/admin/returns', '/api/admin/profit-receipts', '/api/admin/capital']) {
      await http().get(path).set(I()).expect(403);
    }
  });
});
