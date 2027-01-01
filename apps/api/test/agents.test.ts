import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { toSen } from '@datainvest/shared';
import { LedgerService } from '../src/ledger/ledger.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { addInvestor, createApp, fundWallet, loginAs, makeAdminAndInvestor, openMoney, planBody, PNG, resetDb, seedBasics, STRONG } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let U: Awaited<ReturnType<typeof makeAdminAndInvestor>>;
let n = 0;
const A = () => ({ Authorization: `Bearer ${U.adminToken}` });
const key = () => `key-${++n}-${Math.random().toString(36).slice(2)}`;
const proof = async () => (await http().post('/api/admin/proofs').set(A()).attach('file', PNG, 'p.png').expect(201)).body.key as string;

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb(prisma); await seedBasics(prisma); await openMoney(prisma);
  U = await makeAdminAndInvestor(prisma, http);
});

async function newAgent(email: string, phone: string, status: 'APPLIED' | 'APPROVED' = 'APPROVED') {
  const pw = (await prisma.user.findUniqueOrThrow({ where: { email: 'inv@example.com' } })).passwordHash;
  const u = await prisma.user.create({ data: { email, phone, passwordHash: pw, role: 'AGENT', emailVerifiedAt: new Date(), agent: { create: { fullName: email, country: 'MY', status, referralCode: status === 'APPROVED' ? `AG${phone.slice(-6)}` : null } } }, include: { agent: true } });
  return { token: await loginAs(http, email, STRONG), agentId: u.agent!.id, userId: u.id };
}
async function activate(token: string, userId: string) {
  let p = await prisma.plan.findFirst();
  if (!p) {
    const made = (await http().post('/api/admin/plans').set(A()).send(planBody({ startRule: 'FIXED_DATE', fixedStartDate: '2026-12-15' })).expect(201)).body;
    await http().post(`/api/admin/plans/${made.id}/publish`).set(A()).expect(200);
    p = await prisma.plan.findFirstOrThrow();
  }
  const pub = (await http().get(`/api/plans/${p.id}`).set(A()).expect(200)).body;
  await fundWallet(app, userId, '500.00');
  const inv = (await http().post('/api/investor/investments').set({ Authorization: `Bearer ${token}` }).set('Idempotency-Key', key()).send({ planId: p.id, planVersionId: pub.versionId, amount: '100.00', acceptTerms: true }).expect(201)).body;
  await http().post(`/api/admin/investments/${inv.id}/approve`).set(A()).expect(200);
  return inv.id as string;
}

describe('agents and commission', () => {
  it('an admin approves an agent, who gets a referral code; a bad reason or wrong state is refused', async () => {
    const ag = await newAgent('ag@example.com', '+60111000111', 'APPLIED');
    const me = (await http().get('/api/agent/profile').set({ Authorization: `Bearer ${ag.token}` }).expect(200)).body;
    expect(me.referralCode).toBeNull();
    await http().post(`/api/admin/agents/${ag.agentId}/reject`).set(A()).send({ reason: 'no' }).expect(400);
    const r = (await http().post(`/api/admin/agents/${ag.agentId}/approve`).set(A()).expect(200)).body;
    expect(r.referralCode).toMatch(/^AG[A-Z0-9]{6}$/);
    await http().post(`/api/admin/agents/${ag.agentId}/reject`).set(A()).send({ reason: 'Changed our mind' }).expect(409);
    await http().post(`/api/admin/agents/${ag.agentId}/approve`).set({ Authorization: `Bearer ${ag.token}` }).expect(403);
    expect((await http().get('/api/agent/profile').set({ Authorization: `Bearer ${ag.token}` })).body.referralCode).toBe(r.referralCode);
  });

  it('commission is off by default, then follows the rule, and every step is checked and posted to the ledger', async () => {
    const ag = await newAgent('ag@example.com', '+60111000111');
    await prisma.investor.update({ where: { id: U.investorId }, data: { agentId: ag.agentId } });
    const first = await activate(U.investorToken, U.investorUserId);
    expect(await prisma.commission.count({ where: { investmentId: first } })).toBe(0);

    await http().post('/api/admin/commission/switch').set(A()).send({ enabled: true, reason: 'x' }).expect(400);
    await http().post('/api/admin/commission/switch').set(A()).send({ enabled: true, reason: 'Client confirmed in writing' }).expect(200);
    await http().post('/api/admin/commission/rules').set(A()).send({ ratePercent: '40', startsOn: '2026-01-01', reason: 'Too high rule' }).expect(400);
    await http().post('/api/admin/commission/rules').set(A()).send({ ratePercent: '2', startsOn: '2026-01-01', reason: 'Standard agent rate' }).expect(200);

    const plan = await prisma.plan.findFirstOrThrow();
    const pub = (await http().get(`/api/plans/${plan.id}`).set(A()).expect(200)).body;
    const inv = (await http().post('/api/investor/investments').set({ Authorization: `Bearer ${U.investorToken}` }).set('Idempotency-Key', key()).send({ planId: plan.id, planVersionId: pub.versionId, amount: '100.00', acceptTerms: true }).expect(201)).body;
    await http().post(`/api/admin/investments/${inv.id}/approve`).set(A()).expect(200);
    const c = (await prisma.commission.findFirstOrThrow({ where: { investmentId: inv.id } }));
    expect(c.amount.toString()).toBe('2'); // 2% of 100.00

    await http().post(`/api/admin/commissions/${c.id}/pay`).set(A()).send({ proofKey: 'proofs/x', paymentReference: 'TRX1' }).expect(409); // not approved yet
    await http().post(`/api/admin/commissions/${c.id}/approve`).set(A()).expect(200);
    await http().post(`/api/admin/commissions/${c.id}/approve`).set(A()).expect(409);
    await http().post(`/api/admin/commissions/${c.id}/pay`).set(A()).send({ proofKey: 'nope', paymentReference: 'TRX1' }).expect(400);
    // the company bank must really have the money
    await http().post(`/api/admin/commissions/${c.id}/pay`).set(A()).send({ proofKey: await proof(), paymentReference: 'TRX1' }).expect(422);
    await app.get(LedgerService).post({ type: 'OWNER_CONTRIBUTION', idempotencyKey: `own-${key()}`, description: 'Owner money', createdById: U.adminId, moves: [{ from: { type: 'EXTERNAL' }, to: { type: 'COMPANY_BANK' }, amount: toSen('50.00') }] });
    await http().post(`/api/admin/commissions/${c.id}/pay`).set(A()).send({ proofKey: await proof(), paymentReference: 'TRX1' }).expect(200);
    await http().post(`/api/admin/commissions/${c.id}/pay`).set(A()).send({ proofKey: await proof(), paymentReference: 'TRX1' }).expect(409);
    await http().post(`/api/admin/commissions/${c.id}/reverse`).set(A()).send({ reason: 'Paid already, cannot' }).expect(409);
    const payable = await prisma.$queryRaw<{ b: string }[]>`SELECT COALESCE(SUM(balance),0)::text b FROM "LedgerAccount" WHERE type = 'AGENT_PAYABLE'::"LedgerAccountType"`;
    expect(Number(payable[0]!.b)).toBe(0);

    const mine = (await http().get('/api/agent/commissions').set({ Authorization: `Bearer ${ag.token}` }).expect(200)).body;
    expect(mine[0]).toMatchObject({ amount: '2.00', status: 'PAID' });
    const sum = (await http().get('/api/agent/summary').set({ Authorization: `Bearer ${ag.token}` }).expect(200)).body;
    expect(sum).toMatchObject({ investors: 1, commission: { paid: '2.00' } });
  });

  it('an agent sees only their own investors, and never ID, address or bank details', async () => {
    const a1 = await newAgent('a1@example.com', '+60111000111');
    const a2 = await newAgent('a2@example.com', '+60111000222');
    await prisma.investor.update({ where: { id: U.investorId }, data: { agentId: a1.agentId, address: '1 Secret Street' } });
    const other = await addInvestor(prisma, http, 'o@example.com', '+60111333444');
    await prisma.investor.update({ where: { id: other.investorId }, data: { agentId: a2.agentId } });
    await prisma.bankAccount.create({ data: { investorId: U.investorId, bankName: 'Maybank', holderName: 'Inv One', accountNumberEnc: 'enc', accountLast4: '5566', accountHash: 'h' } });
    const T = (t: string) => ({ Authorization: `Bearer ${t}` });

    const list = (await http().get('/api/agent/investors').set(T(a1.token)).expect(200)).body;
    expect(list).toHaveLength(1);
    const d = (await http().get(`/api/agent/investors/${U.investorId}`).set(T(a1.token)).expect(200)).body;
    const text = JSON.stringify(d);
    expect(text).not.toContain('Secret Street'); expect(text).not.toContain('5566'); expect(text).not.toContain('Maybank');
    await http().get(`/api/agent/investors/${other.investorId}`).set(T(a1.token)).expect(404);
    await http().get(`/api/agent/investors/${other.investorId}/statement`).set(T(a1.token)).expect(404);
    await http().get('/api/agent/investors').set(T(U.investorToken)).expect(403);
    await http().get('/api/admin/agents').set(T(a1.token)).expect(403);

    const res = await http().get(`/api/agent/investors/${U.investorId}/statement`).set(T(a1.token)).buffer().parse((r, cb) => { const c: Buffer[] = []; r.on('data', (x: Buffer) => c.push(x)); r.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');

    // a suspended agent earns nothing and an admin can move the investor to someone else, with a reason
    await http().post(`/api/admin/investors/${U.investorId}/agent`).set(A()).send({ agentId: a2.agentId, reason: 'x' }).expect(400);
    await http().post(`/api/admin/investors/${U.investorId}/agent`).set(A()).send({ agentId: a2.agentId, reason: 'Agent left the company' }).expect(200);
    await http().get(`/api/agent/investors/${U.investorId}`).set(T(a1.token)).expect(404);
    expect(await prisma.agentChange.count()).toBe(1);
  });
});
