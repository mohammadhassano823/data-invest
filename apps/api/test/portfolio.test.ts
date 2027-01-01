import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CryptoService } from '../src/common/services/crypto.service';
import { InvestmentsService } from '../src/investments/investments.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { addInvestor, createApp, fundWallet, makeAdminAndInvestor, openMoney, planBody, PNG, resetDb, seedBasics } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let U: Awaited<ReturnType<typeof makeAdminAndInvestor>>;
let n = 0;
const A = () => ({ Authorization: `Bearer ${U.adminToken}` });
const I = () => ({ Authorization: `Bearer ${U.investorToken}` });
const key = () => `key-${++n}-${Math.random().toString(36).slice(2)}`;
const sum = async (t: string) => Number((await prisma.$queryRaw<{ s: string }[]>`SELECT COALESCE(SUM(balance),0)::text s FROM "LedgerAccount" WHERE type = ${t}::"LedgerAccountType"`)[0]!.s);
const proof = async () => (await http().post('/api/admin/proofs').set(A()).attach('file', PNG, 'p.png').expect(201)).body.key as string;

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb(prisma); await seedBasics(prisma); await openMoney(prisma);
  U = await makeAdminAndInvestor(prisma, http);
});

async function activeInvestment(token = I(), userId = () => U.investorUserId) {
  let p = await prisma.plan.findFirst();
  if (!p) {
    const made = (await http().post('/api/admin/plans').set(A()).send(planBody({ startRule: 'FIXED_DATE', fixedStartDate: '2026-12-15' })).expect(201)).body;
    await http().post(`/api/admin/plans/${made.id}/publish`).set(A()).expect(200);
    p = await prisma.plan.findFirstOrThrow();
  }
  const pub = (await http().get(`/api/plans/${p.id}`).set(A()).expect(200)).body;
  await fundWallet(app, userId(), '500.00');
  const inv = (await http().post('/api/investor/investments').set(token).set('Idempotency-Key', key()).send({ planId: p.id, planVersionId: pub.versionId, amount: '100.00', acceptTerms: true }).expect(201)).body;
  await http().post(`/api/admin/investments/${inv.id}/approve`).set(A()).expect(200);
  return { id: inv.id as string, planId: p.id };
}
const loss = (id: string, amount = '20.00', over: Record<string, unknown> = {}) => http().post(`/api/admin/investments/${id}/loss`).set(A()).send({ amount, lossDate: '2026-12-16', reason: 'A server batch was lost in a fire at the site.', proofKey: 'x', ...over });

describe('portfolio, losses and statements', () => {
  it('shows live profit and loss, and the loss reduces the principal paid back', async () => {
    const { id } = await activeInvestment();
    const before = (await http().get('/api/investor/portfolio').set(I()).expect(200)).body;
    expect(before.totals).toMatchObject({ invested: '100.00', loss: '0.00', profitPending: '80.00', netIsLoss: false });

    const pk = await proof();
    await loss(id, '20.00', { proofKey: pk }).expect(200);
    const mid = (await http().get('/api/investor/portfolio').set(I()).expect(200)).body;
    expect(mid.totals).toMatchObject({ loss: '20.00', netResult: '20.00', netIsLoss: true });
    expect(mid.investments[0]).toMatchObject({ loss: '20.00', projectedFinal: '160.00' });

    // mature, record real profit, pay
    await app.get(InvestmentsService).runDaily('2027-01-12');
    const rid = (await prisma.returnSchedule.findFirstOrThrow({ where: { investmentId: id } })).id;
    const rec = (await http().post('/api/admin/profit-receipts').set(A()).set('Idempotency-Key', key()).send({ source: 'BUSINESS_ACTIVITY', description: 'Business income for the period', amount: '80.00', receivedOn: '2026-12-18', proofKey: await proof() }).expect(201)).body;
    await http().post(`/api/admin/returns/${rid}/allocate`).set(A()).send({ receiptId: rec.id, amount: '80.00' }).expect(200);
    await http().post(`/api/admin/returns/${rid}/approve`).set(A()).expect(200);
    await http().post(`/api/admin/returns/${rid}/pay`).set(A()).expect(200);

    const w = (await http().get('/api/investor/wallet').set(I()).expect(200)).body;
    expect(w).toMatchObject({ available: '560.00', invested: '0.00' }); // 400 left + 80 profit + 80 principal (100 - 20 loss)
    const after = (await http().get('/api/investor/portfolio').set(I()).expect(200)).body;
    expect(after.totals).toMatchObject({ profitReceived: '80.00', loss: '20.00', netResult: '60.00', netIsLoss: false });
    const cash = (await sum('INVESTOR_MONEY_BANK')) + (await sum('CAPITAL_IN_BUSINESS'));
    const owed = (await sum('INVESTOR_AVAILABLE')) + (await sum('INVESTOR_RESERVED')) + (await sum('INVESTOR_INVESTED')) + (await sum('RETURN_POOL'));
    expect(cash).toBe(owed);
  });

  it('a loss needs proof, a real reason, a real date, and can never exceed the amount invested', async () => {
    const { id } = await activeInvestment();
    await loss(id).expect(400);                                              // proof key not from the proof folder
    const pk = await proof();
    await loss(id, '20.00', { proofKey: pk, reason: 'short' }).expect(400);
    await loss(id, '20.00', { proofKey: pk, lossDate: '2099-01-01' }).expect(400);
    await loss(id, '100.01', { proofKey: pk }).expect(422);
    await loss(id, '60.00', { proofKey: pk }).expect(200);
    await loss(id, '40.01', { proofKey: pk }).expect(422);
    await expect(prisma.investmentLoss.deleteMany({})).rejects.toThrow(/append-only/);
    await http().post(`/api/admin/investments/${id}/loss`).set(I()).send({}).expect(403);
  });

  it('a loss of a percentage can be shared across a whole plan', async () => {
    const a = await activeInvestment();
    const b = await addInvestor(prisma, http, 'b@example.com', '+60111222333');
    await activeInvestment({ Authorization: `Bearer ${b.token}` }, () => b.userId);
    const r = (await http().post(`/api/admin/plans/${a.planId}/loss`).set(A()).send({ percent: '10', lossDate: '2026-12-16', reason: 'The data centre lost one cooling unit.', proofKey: await proof() }).expect(200)).body;
    expect(r).toMatchObject({ investments: 2, total: '20.00' });
    expect((await http().get('/api/investor/portfolio').set(I()).expect(200)).body.totals.loss).toBe('10.00');
  });

  it('the statement is a real PDF for any chosen period, is recorded, and notifies the investor', async () => {
    await activeInvestment();
    const res = await http().get('/api/investor/statement?from=2026-12-01T00:00:00Z&to=2027-01-31T23:59:59Z').set(I()).buffer().parse((r, cb) => { const c: Buffer[] = []; r.on('data', (d: Buffer) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(res.headers['content-type']).toMatch(/pdf/);
    expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    expect(await prisma.auditLog.count({ where: { action: 'STATEMENT_DOWNLOADED' } })).toBe(1);
    const nt = (await http().get('/api/notifications').set(I()).expect(200)).body;
    expect(nt.items.some((x: { title: string }) => x.title === 'Statement created')).toBe(true);
    await http().get('/api/investor/statement?from=2027-02-01&to=2026-01-01').set(I()).expect(400);
    await http().post(`/api/notifications/${nt.items[0].id}/read`).set(I()).expect(200);
    await http().post('/api/notifications/read-all').set(I()).expect(200);
    expect((await http().get('/api/notifications').set(I()).expect(200)).body.unread).toBe(0);
  });

  it('the admin sees every investor with full details, can export, and every reveal is logged', async () => {
    const { id } = await activeInvestment();
    await prisma.bankAccount.create({ data: { investorId: U.investorId, bankName: 'Maybank', holderName: 'Inv One', accountNumberEnc: app.get(CryptoService).encrypt('112233445566'), accountLast4: '5566', accountHash: 'h' } });
    void id;
    const list = (await http().get('/api/admin/investors?search=inv').set(A()).expect(200)).body;
    expect(list[0]).toMatchObject({ invested: '100.00', investments: 1 });
    const d = (await http().get(`/api/admin/investors/${U.investorId}`).set(A()).expect(200)).body;
    expect(d.bankAccounts[0].accountNumber).toBe('•••• 5566');
    expect(JSON.stringify(d)).not.toContain('112233445566');
    const full = (await http().post(`/api/admin/investors/${U.investorId}/bank-accounts/${d.bankAccounts[0].id}/reveal`).set(A()).expect(200)).body;
    expect(full.accountNumber).toBe('112233445566');
    expect(await prisma.auditLog.count({ where: { action: 'BANK_NUMBER_REVEALED' } })).toBe(1);
    const csv = (await http().get('/api/admin/reports/investors.csv').set(A()).expect(200)).text;
    expect(csv).toContain('Invested (RM)');
    await http().get('/api/admin/investors').set(I()).expect(403);
  });
});
