import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, makeAdminAndInvestor, PNG, resetDb, seedBasics } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let admin = '';
let investor = '';
const A = () => ({ Authorization: `Bearer ${admin}` });

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb(prisma); await seedBasics(prisma);
  const u = await makeAdminAndInvestor(prisma, http); admin = u.adminToken; investor = u.investorToken;
});

const today = new Date().toISOString().slice(0, 10);
async function proof() { return (await http().post('/api/admin/proofs').set(A()).attach('file', PNG, { filename: 'p.png', contentType: 'image/png' }).expect(201)).body.key as string; }

describe('business accounts', () => {
  it('counts income, costs and losses per unit; needs proof; cancels by reversal; investors see totals only', async () => {
    const off = (await http().post('/api/admin/business/units').set(A()).send({ name: 'Data centre rooms', mode: 'OFFLINE', description: 'Rented rack space', location: 'Johor' }).expect(201)).body;
    const on = (await http().post('/api/admin/business/units').set(A()).send({ name: 'Cloud hosting', mode: 'ONLINE', website: 'https://example.test' }).expect(201)).body;
    await http().post('/api/admin/business/units').set(A()).send({ name: 'Data centre rooms', mode: 'OFFLINE' }).expect(409);

    const key = await proof();
    const body = (over = {}) => ({ unitId: off.id, kind: 'INCOME', category: 'Rent', description: 'Rent for March from customer A', amount: '1000.00', entryDate: today, proofKey: key, ...over });
    await http().post('/api/admin/business/entries').set(A()).set('Idempotency-Key', 'key-biz-0-xxxx').send(body({ proofKey: 'x/y' })).expect(400);       // proof is compulsory
    await http().post('/api/admin/business/entries').set(A()).set('Idempotency-Key', 'key-biz-0b-xxxx').send(body({ entryDate: '2999-01-01' })).expect(400); // not in the future
    const inc = (await http().post('/api/admin/business/entries').set(A()).set('Idempotency-Key', 'key-biz-1-xxxx').send(body()).expect((r) => { if (r.status !== 201) throw new Error(JSON.stringify(r.body)); })).body;
    await http().post('/api/admin/business/entries').set(A()).set('Idempotency-Key', 'key-biz-2-xxxx').send(body({ kind: 'EXPENSE', category: 'Electricity', description: 'Power bill for March', amount: '300.00' })).expect(201);
    await http().post('/api/admin/business/entries').set(A()).set('Idempotency-Key', 'key-biz-3-xxxx').send(body({ unitId: on.id, kind: 'LOSS', category: 'Server failure', description: 'Two servers broke and were written off', amount: '150.50' })).expect(201);
    const wrong = (await http().post('/api/admin/business/entries').set(A()).set('Idempotency-Key', 'key-biz-4-xxxx').send(body({ amount: '5000.00', description: 'Typed the wrong amount here' })).expect(201)).body;

    await http().post(`/api/admin/business/entries/${wrong.id}/reverse`).set(A()).send({ reason: 'x' }).expect(400);
    await http().post(`/api/admin/business/entries/${wrong.id}/reverse`).set(A()).send({ reason: 'Wrong amount typed, cancelling it' }).expect(200);
    await http().post(`/api/admin/business/entries/${wrong.id}/reverse`).set(A()).send({ reason: 'Wrong amount typed, cancelling it' }).expect(409);

    const s = (await http().get('/api/admin/business/summary').set(A()).expect(200)).body;
    expect(s.total.income).toBe('1000.00');
    expect(s.total.expenses).toBe('300.00');
    expect(s.total.losses).toBe('150.50');
    expect(s.total.net).toBe('549.50');
    const unitOff = s.units.find((u: { id: string }) => u.id === off.id);
    expect(unitOff.total.net).toBe('700.00');
    expect(s.units.find((u: { id: string }) => u.id === on.id).total.netIsLoss).toBe(true);

    // an entry can never be changed or deleted, even directly in the database
    await expect(prisma.businessEntry.update({ where: { id: inc.id }, data: { amount: '1.00' } })).rejects.toThrow();
    await expect(prisma.businessEntry.delete({ where: { id: inc.id } })).rejects.toThrow();

    // investors see the totals, never the lines or files; others cannot write
    const view = (await http().get('/api/business/overview').set('Authorization', `Bearer ${investor}`).expect(200)).body;
    expect(view.total.net).toBe('549.50');
    expect(JSON.stringify(view)).not.toContain('proofs/');
    await http().get('/api/admin/business/entries').set('Authorization', `Bearer ${investor}`).expect(403);
    await http().post('/api/admin/business/entries').set('Authorization', `Bearer ${investor}`).send(body()).expect(403);
  });
});
