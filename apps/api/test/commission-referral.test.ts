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
  const pub = (await http().get(`/api/plans/${p.id}`).expect(200)).body;
  await fundWallet(app, userId, '500.00');
  const inv = (await http().post('/api/investor/investments').set({ Authorization: `Bearer ${token}` }).set('Idempotency-Key', key()).send({ planId: p.id, planVersionId: pub.versionId, amount: '100.00', acceptTerms: true }).expect(201)).body;
  await http().post(`/api/admin/investments/${inv.id}/approve`).set(A()).expect(200);
  return inv.id as string;
}


const on = () => prisma.setting.upsert({ where: { key: 'commission.enabled' }, update: { value: true }, create: { key: 'commission.enabled', value: true } });
const rule = (b: Record<string, unknown>) => http().post('/api/admin/commission/rules').set(A()).send({ startsOn: '2026-01-01', reason: 'Set by the Super Admin', ...b }).expect(200);
const recruit = (agentId: string, recruiterId: string | null) => http().post(`/api/admin/agents/${agentId}/recruiter`).set(A()).send({ recruiterId, reason: 'Recruited by this agent' });

describe('direct and referral commission', () => {
  it('one investment earns a direct commission for the agent and a separate referral commission for the recruiter, and nothing for anyone higher', async () => {
    await on();
    const top = await newAgent('top@example.com', '+60111000100');
    const a = await newAgent('a@example.com', '+60111000101');
    const b = await newAgent('b@example.com', '+60111000102');
    await recruit(a.agentId, top.agentId).expect(200);
    await recruit(b.agentId, a.agentId).expect(200);
    await rule({ type: 'DIRECT', ratePercent: '2' });
    await rule({ type: 'REFERRAL', ratePercent: '1' });
    await prisma.investor.update({ where: { id: U.investorId }, data: { agentId: b.agentId } });
    const invId = await activate(U.investorToken, U.investorUserId);
    const rows = await prisma.commission.findMany({ where: { investmentId: invId }, orderBy: { type: 'asc' } });
    expect(rows).toHaveLength(2);
    const d = rows.find((r) => r.type === 'DIRECT')!; const r = rows.find((x) => x.type === 'REFERRAL')!;
    expect(d.agentId).toBe(b.agentId); expect(d.amount.toString()).toBe('2'); expect(d.sourceAgentId).toBe(b.agentId);
    expect(r.agentId).toBe(a.agentId); expect(r.amount.toString()).toBe('1'); expect(r.sourceAgentId).toBe(b.agentId);
    expect(await prisma.commission.count({ where: { agentId: top.agentId } })).toBe(0); // one level only
    expect(await prisma.auditLog.count({ where: { action: 'COMMISSION_CALCULATED' } })).toBe(2);
    // running the calculation again never makes a second copy
    const { CommissionService } = await import('../src/agent/commission.service');
    await prisma.$transaction((tx) => app.get(CommissionService).accrue(tx, invId));
    expect(await prisma.commission.count({ where: { investmentId: invId } })).toBe(2);
  });

  it('supports fixed amounts, a minimum investment and a plan; each type is judged on its own rule', async () => {
    await on();
    const a = await newAgent('a@example.com', '+60111000101');
    const b = await newAgent('b@example.com', '+60111000102');
    await recruit(b.agentId, a.agentId).expect(200);
    await rule({ type: 'DIRECT', ratePercent: '2', minInvestment: '500' }); // the investment is RM 100, so no direct commission
    await rule({ type: 'REFERRAL', fixedAmount: '3.50' });
    await http().post('/api/admin/commission/rules').set(A()).send({ type: 'REFERRAL', ratePercent: '1', fixedAmount: '2', startsOn: '2026-01-01', reason: 'both given' }).expect(400);
    await http().post('/api/admin/commission/rules').set(A()).send({ type: 'REFERRAL', startsOn: '2026-01-01', reason: 'neither given' }).expect(400);
    await prisma.investor.update({ where: { id: U.investorId }, data: { agentId: b.agentId } });
    const invId = await activate(U.investorToken, U.investorUserId);
    const rows = await prisma.commission.findMany({ where: { investmentId: invId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'REFERRAL', agentId: a.agentId });
    expect(rows[0]!.amount.toString()).toBe('3.5'); expect(rows[0]!.fixedAmount?.toString()).toBe('3.5');
  });

  it('a plan rule is used before the all-plans rule', async () => {
    await on();
    const b = await newAgent('b@example.com', '+60111000102');
    await prisma.investor.update({ where: { id: U.investorId }, data: { agentId: b.agentId } });
    const made = (await http().post('/api/admin/plans').set(A()).send(planBody({ startRule: 'FIXED_DATE', fixedStartDate: '2026-12-15' })).expect(201)).body;
    await http().post(`/api/admin/plans/${made.id}/publish`).set(A()).expect(200);
    await rule({ type: 'DIRECT', ratePercent: '2' });
    await rule({ type: 'DIRECT', ratePercent: '5', planId: made.id });
    const invId = await activate(U.investorToken, U.investorUserId);
    expect((await prisma.commission.findFirstOrThrow({ where: { investmentId: invId } })).amount.toString()).toBe('5');
  });

  it('refuses wrong referral links: self, loops, unapproved recruiters; and only an approved agent code recruits at sign-up', async () => {
    const a = await newAgent('a@example.com', '+60111000101');
    const b = await newAgent('b@example.com', '+60111000102');
    const pending = await newAgent('p@example.com', '+60111000103', 'APPLIED');
    await recruit(a.agentId, a.agentId).expect(400);
    await recruit(b.agentId, pending.agentId).expect(400);
    await recruit(b.agentId, a.agentId).expect(200);
    await recruit(a.agentId, b.agentId).expect(400); // loop
    await http().post(`/api/admin/agents/${b.agentId}/recruiter`).set({ Authorization: `Bearer ${b.token}` }).send({ recruiterId: null, reason: 'I want out' }).expect(403);
    expect(await prisma.auditLog.count({ where: { action: 'AGENT_RECRUITER_CHANGED' } })).toBe(1);
    const code = (await prisma.agent.findUniqueOrThrow({ where: { id: a.agentId } })).referralCode!;
    const apply = (email: string, phone: string, recruiterCode?: string) => http().post('/api/auth/agent/apply').send({ fullName: 'New Agent', email, phone, country: 'MY', password: STRONG, confirmPassword: STRONG, acceptTerms: true, recruiterCode });
    expect((await apply('x1@example.com', '+60111000201', 'NOPE1234').expect(400)).body.code).toBe('RECRUITER_CODE_INVALID');
    await apply('x2@example.com', '+60111000202', ` ${code.toLowerCase()} `).expect(201);
    expect((await prisma.agent.findFirstOrThrow({ where: { user: { email: 'x2@example.com' } } })).recruitedByAgentId).toBe(a.agentId);
    await apply('x3@example.com', '+60111000203').expect(201); // the code is optional
  });

  it('reversing an investment reverses both commissions; a paid one is left and flagged', async () => {
    await on();
    const a = await newAgent('a@example.com', '+60111000101');
    const b = await newAgent('b@example.com', '+60111000102');
    await recruit(b.agentId, a.agentId).expect(200);
    await rule({ type: 'DIRECT', ratePercent: '2' }); await rule({ type: 'REFERRAL', ratePercent: '1' });
    await prisma.investor.update({ where: { id: U.investorId }, data: { agentId: b.agentId } });
    const invId = await activate(U.investorToken, U.investorUserId);
    const rows = await prisma.commission.findMany({ where: { investmentId: invId } });
    for (const c of rows) await http().post(`/api/admin/commissions/${c.id}/approve`).set(A()).expect(200);
    const res = (await http().post(`/api/admin/commissions/by-investment/${invId}/reverse`).set(A()).send({ reason: 'Investment was reversed' }).expect(200)).body;
    expect(res.reversed).toHaveLength(2); expect(res.paid).toHaveLength(0);
    expect((await prisma.commission.findMany({ where: { investmentId: invId } })).map((c) => c.status)).toEqual(['REVERSED', 'REVERSED']);
    await http().post(`/api/admin/commissions/by-investment/${invId}/reverse`).set(A()).send({ reason: 'Again' }).expect(200); // nothing left to do, no error
    expect(await prisma.journalEntry.count({ where: { type: 'REVERSAL', linkedType: 'COMMISSION' } })).toBe(2);
  });

  it('shows the details to the Super Admin and the right part to each agent, with filters and an export', async () => {
    await on();
    const a = await newAgent('a@example.com', '+60111000101');
    const b = await newAgent('b@example.com', '+60111000102');
    await recruit(b.agentId, a.agentId).expect(200);
    await rule({ type: 'DIRECT', ratePercent: '2' }); await rule({ type: 'REFERRAL', ratePercent: '1' });
    await prisma.investor.update({ where: { id: U.investorId }, data: { agentId: b.agentId } });
    await activate(U.investorToken, U.investorUserId);
    const all = (await http().get('/api/admin/commissions').set(A()).expect(200)).body;
    expect(all).toHaveLength(2);
    const ref = all.find((x: { type: string }) => x.type === 'REFERRAL');
    expect(ref).toMatchObject({ agent: 'a@example.com', sourceAgent: 'b@example.com', amount: '1.00', status: 'PENDING' });
    expect(ref.investment).toBeTruthy(); expect(ref.plan).toBeTruthy(); expect(ref.investor).not.toMatch(/^Customer of/);
    expect((await http().get('/api/admin/commissions?type=DIRECT').set(A()).expect(200)).body).toHaveLength(1);
    expect((await http().get(`/api/admin/commissions?agentId=${a.agentId}`).set(A()).expect(200)).body).toHaveLength(1);
    const stmt = (await http().get('/api/admin/commissions/statement').set(A()).expect(200)).body;
    expect(stmt).toHaveLength(2);
    const csv = (await http().get('/api/admin/commissions/export.csv').set(A()).expect(200)).text;
    expect(csv).toContain('REFERRAL'); expect(csv).toContain('DIRECT');
    // the direct agent sees only the direct one; the recruiter sees the referral one without the customer's name
    const mineB = (await http().get('/api/agent/commissions').set({ Authorization: `Bearer ${b.token}` }).expect(200)).body;
    expect(mineB.map((x: { type: string }) => x.type)).toEqual(['DIRECT']);
    const mineA = (await http().get('/api/agent/commissions').set({ Authorization: `Bearer ${a.token}` }).expect(200)).body;
    expect(mineA).toHaveLength(1); expect(mineA[0].type).toBe('REFERRAL'); expect(mineA[0].investor).toBe('Customer of b@example.com');
    const sumA = (await http().get('/api/agent/summary').set({ Authorization: `Bearer ${a.token}` }).expect(200)).body;
    expect(sumA.referralCommission.pending).toBe('1.00'); expect(sumA.directCommission.pending).toBe('0.00');
    const recruits = (await http().get('/api/agent/recruits').set({ Authorization: `Bearer ${a.token}` }).expect(200)).body;
    expect(recruits[0]).toMatchObject({ name: 'b@example.com' }); expect(recruits[0].referralCommission.pending).toBe('1.00');
    await http().get('/api/admin/commissions').set({ Authorization: `Bearer ${a.token}` }).expect(403);
  });

  it('an old commission keeps working: it is a direct commission and follows the same steps', async () => {
    const b = await newAgent('b@example.com', '+60111000102');
    await prisma.investor.update({ where: { id: U.investorId }, data: { agentId: b.agentId } });
    const invId = await activate(U.investorToken, U.investorUserId);
    const c = await prisma.commission.create({ data: { agentId: b.agentId, investmentId: invId, ratePercent: '2', amount: '2.00' } });
    expect(c.type).toBe('DIRECT');
    await http().post(`/api/admin/commissions/${c.id}/approve`).set(A()).expect(200);
    await http().post(`/api/admin/commissions/${c.id}/reverse`).set(A()).send({ reason: 'Changed our mind' }).expect(200);
  });
});
