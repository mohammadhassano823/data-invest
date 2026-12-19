import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, makeAdminAndInvestor, planBody, resetDb, seedBasics } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let admin = '';
let investor = '';

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb(prisma);
  await seedBasics(prisma);
  const u = await makeAdminAndInvestor(prisma, http);
  admin = u.adminToken; investor = u.investorToken;
});

const create = async (over = {}) => (await http().post('/api/admin/plans').set('Authorization', `Bearer ${admin}`).send(planBody(over)).expect(201)).body;
const publish = (id: string) => http().post(`/api/admin/plans/${id}/publish`).set('Authorization', `Bearer ${admin}`).expect(200);

describe('plans', () => {
  it('only the Super Admin manages plans', async () => {
    await http().post('/api/admin/plans').set('Authorization', `Bearer ${investor}`).send(planBody()).expect(403);
    await http().get('/api/admin/plans').expect(401);
  });

  it('a draft is hidden; publishing makes it visible with correct figures', async () => {
    const plan = await create();
    expect((await http().get('/api/plans').expect(200)).body).toHaveLength(0);
    await http().get(`/api/plans/${plan.id}`).expect(404);
    await publish(plan.id);
    const list = (await http().get('/api/plans').expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Daily Profit Plan', exampleProfit: '80.00', exampleTotal: '180.00' });
  });

  it('the preview matches the client example: RM 100 from 15 Dec 2026 matures 12 Jan 2027', async () => {
    const plan = await create();
    await publish(plan.id);
    const r = (await http().post(`/api/plans/${plan.id}/preview`).send({ amount: '100.00', startDate: '2026-12-15' }).expect(200)).body;
    expect(r).toMatchObject({ amount: '100.00', totalProfit: '80.00', totalReturn: '180.00', startDate: '2026-12-15', maturityDate: '2027-01-12', totalDays: 28 });
    expect(r.schedule).toEqual([{ number: 1, dueDate: '2027-01-12', profit: '80.00', principal: '100.00' }]);
  });

  it('the schedule preview works for the smallest and largest amount, and can copy and delete a plan', async () => {
    const body = planBody({ amountFixed: false, minAmount: '100.00', maxAmount: '500.00' });
    const r = await http().post('/api/admin/plans/schedule-preview').set('Authorization', `Bearer ${admin}`).send(body).expect(200);
    expect(r.body.minimum.totalReturn).toBe('180.00');
    expect(r.body.maximum.schedule.length).toBeGreaterThan(0);
    expect(typeof r.body.maximum.schedule[0].profit).toBe('string');
    const p = await create();
    const copy = await http().post(`/api/admin/plans/${p.id}/copy`).set('Authorization', `Bearer ${admin}`).expect(200);
    await http().delete(`/api/admin/plans/${copy.body.id}`).set('Authorization', `Bearer ${admin}`).expect(200);
  });

  it('refuses an amount outside the plan limits', async () => {
    const plan = await create();
    await publish(plan.id);
    const r = await http().post(`/api/plans/${plan.id}/preview`).send({ amount: '150.00' }).expect(422);
    expect(r.body.code).toBe('AMOUNT_OUT_OF_RANGE');
  });

  it('a published version is locked; a change is a new version', async () => {
    const plan = await create();
    await publish(plan.id);
    // Editing needs a draft, and there is none.
    await http().patch(`/api/admin/plans/${plan.id}/draft`).set('Authorization', `Bearer ${admin}`).send(planBody({ name: 'Hacked' })).expect(409);
    // The database itself also refuses to change a published version.
    const v = await prisma.planVersion.findFirstOrThrow({ where: { planId: plan.id } });
    await expect(prisma.planVersion.update({ where: { id: v.id }, data: { name: 'Hacked' } })).rejects.toThrow(/locked/);

    const next = (await http().post(`/api/admin/plans/${plan.id}/new-version`).set('Authorization', `Bearer ${admin}`).expect(200)).body;
    expect(next.versions.map((x: { version: number }) => x.version)).toEqual([2, 1]);
    await http().patch(`/api/admin/plans/${plan.id}/draft`).set('Authorization', `Bearer ${admin}`).send(planBody({ roiPercent: '90' })).expect(200);
    // Investors still see version 1 until version 2 is published.
    let r = (await http().post(`/api/plans/${plan.id}/preview`).send({ amount: '100.00' }).expect(200)).body;
    expect(r.totalProfit).toBe('80.00');
    await publish(plan.id);
    r = (await http().post(`/api/plans/${plan.id}/preview`).send({ amount: '100.00' }).expect(200)).body;
    expect(r.totalProfit).toBe('90.00');
  });

  it('refuses invalid rules: fixed profit with a flexible amount, weekly payout on 10 days', async () => {
    await http().post('/api/admin/plans').set('Authorization', `Bearer ${admin}`)
      .send(planBody({ amountFixed: false, minAmount: '100.00', maxAmount: '500.00', profitMethod: 'FIXED_AMOUNT', fixedProfit: '80.00', roiPercent: undefined })).expect(400);
    await http().post('/api/admin/plans').set('Authorization', `Bearer ${admin}`)
      .send(planBody({ durationValue: 10, payoutTiming: 'WEEKLY' })).expect(400);
  });

  it('a paused plan disappears from the website, and the change is audited', async () => {
    const plan = await create();
    await publish(plan.id);
    await http().post(`/api/admin/plans/${plan.id}/status`).set('Authorization', `Bearer ${admin}`).send({ status: 'PAUSED', reason: 'Checking numbers' }).expect(200);
    expect((await http().get('/api/plans').expect(200)).body).toHaveLength(0);
    const actions = (await prisma.auditLog.findMany({ select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['PLAN_CREATED', 'PLAN_PUBLISHED', 'PLAN_STATUS_CHANGED']));
  });
});
