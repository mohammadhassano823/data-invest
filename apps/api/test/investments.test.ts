import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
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
beforeEach(async () => {
  await resetDb(prisma);
  await seedBasics(prisma);
  await openMoney(prisma);
  U = await makeAdminAndInvestor(prisma, http);
});

async function plan(over = {}) {
  const p = (await http().post('/api/admin/plans').set(A()).send(planBody({ startRule: 'FIXED_DATE', fixedStartDate: '2026-12-15', ...over })).expect(201)).body;
  await http().post(`/api/admin/plans/${p.id}/publish`).set(A()).expect(200);
  const pub = (await http().get(`/api/plans/${p.id}`).set(A()).expect(200)).body;
  return { id: p.id as string, versionId: pub.versionId as string };
}
const invest = (token: string, p: { id: string; versionId: string }, amount = '100.00', extra = {}) =>
  http().post('/api/investor/investments').set('Authorization', `Bearer ${token}`).set('Idempotency-Key', key())
    .send({ planId: p.id, planVersionId: p.versionId, amount, acceptTerms: true, ...extra });
const wallet = async (token = U.investorToken) => (await http().get('/api/investor/wallet').set('Authorization', `Bearer ${token}`).expect(200)).body;

describe('investing from the wallet', () => {
  it("the client's example: RM 100 from 15 Dec 2026 gives RM 80 profit, RM 180 total, paid 12 Jan 2027", async () => {
    const p = await plan();
    await fundWallet(app, U.investorUserId, '500.00');
    const inv = (await invest(U.investorToken, p).expect(201)).body;
    expect(inv).toMatchObject({ status: 'UNDER_REVIEW', amount: '100.00', projectedProfit: '80.00', totalReturn: '180.00' });
    expect(await wallet()).toMatchObject({ available: '400.00', reserved: '100.00', invested: '0.00' });

    await http().post(`/api/admin/investments/${inv.id}/approve`).set(A()).expect(200);
    const after = (await http().get(`/api/investor/investments/${inv.id}`).set(I()).expect(200)).body;
    expect(after).toMatchObject({ status: 'ACTIVE', startDate: '2026-12-15', maturityDate: '2027-01-12' });
    expect(after.returns).toEqual([{ number: 1, dueDate: '2027-01-12', profit: '80.00', principal: '100.00', status: 'SCHEDULED' }]);
    expect(await wallet()).toMatchObject({ available: '400.00', reserved: '0.00', invested: '100.00' });
    // The accepted terms are saved as a copy.
    expect(after.acceptedTerms).toMatchObject({ totalProfit: '80.00', totalReturn: '180.00', name: 'Daily Profit Plan' });
  });

  it('accepted terms and amounts cannot be edited afterwards, even directly in the database', async () => {
    const p = await plan();
    await fundWallet(app, U.investorUserId, '500.00');
    const inv = (await invest(U.investorToken, p).expect(201)).body;
    await expect(prisma.investment.update({ where: { id: inv.id }, data: { amount: '999.00' } })).rejects.toThrow(/cannot be edited/);
    await expect(prisma.investment.update({ where: { id: inv.id }, data: { acceptedTerms: {} } })).rejects.toThrow(/cannot be edited/);
  });

  it('refuses when the wallet is too small, and nothing is held', async () => {
    const p = await plan();
    await fundWallet(app, U.investorUserId, '50.00');
    const r = await invest(U.investorToken, p).expect(422);
    expect(r.body.code).toBe('INSUFFICIENT_FUNDS');
    expect(await prisma.investment.count()).toBe(0);
  });

  it('needs the terms accepted and the plan version the investor saw', async () => {
    const p = await plan();
    await fundWallet(app, U.investorUserId, '500.00');
    await invest(U.investorToken, p, '100.00', { acceptTerms: false }).expect(400);
    const r = await invest(U.investorToken, p, '100.00', { planVersionId: '00000000-0000-4000-8000-000000000000' }).expect(409);
    expect(r.body.code).toBe('PLAN_CHANGED');
  });

  it('two requests on the same wallet: only the one that fits succeeds', async () => {
    const p = await plan({ amountFixed: false, minAmount: '10.00', maxAmount: '100.00' });
    await fundWallet(app, U.investorUserId, '100.00');
    const [a, b] = await Promise.all([invest(U.investorToken, p, '80.00'), invest(U.investorToken, p, '80.00')]);
    expect([a.status, b.status].sort()).toEqual([201, 422]);
    expect(await wallet()).toMatchObject({ available: '20.00', reserved: '80.00' });
  });

  it('rejecting needs a reason and gives the money back; so does cancelling', async () => {
    const p = await plan();
    await fundWallet(app, U.investorUserId, '300.00');
    const a = (await invest(U.investorToken, p).expect(201)).body;
    await http().post(`/api/admin/investments/${a.id}/reject`).set(A()).send({}).expect(400);
    await http().post(`/api/admin/investments/${a.id}/reject`).set(A()).send({ note: 'Please contact support' }).expect(200);
    expect(await wallet()).toMatchObject({ available: '300.00', reserved: '0.00' });
    expect((await http().get(`/api/investor/investments/${a.id}`).set(I()).expect(200)).body).toMatchObject({ status: 'REJECTED', rejectionReason: 'Please contact support' });

    const b = (await invest(U.investorToken, p).expect(201)).body;
    await http().post(`/api/investor/investments/${b.id}/cancel`).set(I()).expect(200);
    expect(await wallet()).toMatchObject({ available: '300.00', reserved: '0.00' });
    await http().post(`/api/admin/investments/${b.id}/approve`).set(A()).expect(409);
  });

  it('approving twice does not move the money twice', async () => {
    const p = await plan();
    await fundWallet(app, U.investorUserId, '200.00');
    const inv = (await invest(U.investorToken, p).expect(201)).body;
    await Promise.all([http().post(`/api/admin/investments/${inv.id}/approve`).set(A()), http().post(`/api/admin/investments/${inv.id}/approve`).set(A())]);
    await http().post(`/api/admin/investments/${inv.id}/approve`).set(A()).expect(200);
    expect(await wallet()).toMatchObject({ reserved: '0.00', invested: '100.00' });
    expect(await prisma.returnSchedule.count()).toBe(1);
  });

  it('respects the limit per investor and the plan capacity', async () => {
    const p = await plan({ amountFixed: false, minAmount: '10.00', maxAmount: '100.00', perInvestorLimit: '150.00', totalCapacity: '200.00' });
    await fundWallet(app, U.investorUserId, '1000.00');
    await invest(U.investorToken, p, '100.00').expect(201);
    expect((await invest(U.investorToken, p, '100.00').expect(422)).body.code).toBe('INVESTOR_LIMIT');
    const o = await addInvestor(prisma, http, 'two@example.com', '+60177777777');
    await fundWallet(app, o.userId, '1000.00');
    await invest(o.token, p, '100.00').expect(201);
    const o3 = await addInvestor(prisma, http, 'three@example.com', '+60166666666');
    await fundWallet(app, o3.userId, '1000.00');
    expect((await invest(o3.token, p, '10.00').expect(422)).body.code).toBe('PLAN_FULL');
  });

  it('an investor from a country that is not allowed is refused', async () => {
    const p = await plan({ allowedCountries: ['SG'] });
    await fundWallet(app, U.investorUserId, '500.00');
    expect((await invest(U.investorToken, p).expect(403)).body.code).toBe('COUNTRY_NOT_ALLOWED');
  });

  it("another investor cannot see my investment", async () => {
    const p = await plan();
    await fundWallet(app, U.investorUserId, '500.00');
    const inv = (await invest(U.investorToken, p).expect(201)).body;
    const o = await addInvestor(prisma, http, 'two@example.com', '+60177777777');
    await http().get(`/api/investor/investments/${inv.id}`).set('Authorization', `Bearer ${o.token}`).expect(404);
    await http().post(`/api/investor/investments/${inv.id}/cancel`).set('Authorization', `Bearer ${o.token}`).expect(404);
  });

  it('the daily job matures investments and makes returns due, and can safely run twice', async () => {
    const p = await plan();
    await fundWallet(app, U.investorUserId, '500.00');
    const inv = (await invest(U.investorToken, p).expect(201)).body;
    await http().post(`/api/admin/investments/${inv.id}/approve`).set(A()).expect(200);
    const svc = app.get((await import('../src/investments/investments.service')).InvestmentsService);
    expect(await svc.runDaily('2027-01-11')).toMatchObject({ returnsNowDue: 0, investmentsMatured: 0 });
    expect(await svc.runDaily('2027-01-12')).toMatchObject({ returnsNowDue: 1, investmentsMatured: 1 });
    expect(await svc.runDaily('2027-01-12')).toMatchObject({ returnsNowDue: 0, investmentsMatured: 0 });
    const after = (await http().get(`/api/investor/investments/${inv.id}`).set(I()).expect(200)).body;
    expect(after.status).toBe('MATURED');
    expect(after.returns[0].status).toBe('DUE');
  });
});
