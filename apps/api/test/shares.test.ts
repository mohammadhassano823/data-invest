import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { addInvestor, createApp, fundWallet, makeAdminAndInvestor, openMoney, resetDb, seedBasics } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let U: Awaited<ReturnType<typeof makeAdminAndInvestor>>;
let n = 0;
const A = () => ({ Authorization: `Bearer ${U.adminToken}` });
const I = () => ({ Authorization: `Bearer ${U.investorToken}` });
const key = () => `key-${++n}-${Math.random().toString(36).slice(2)}`;
const cls = (over: Record<string, unknown> = {}) => ({ name: 'Ordinary', rights: 'One vote per share and a share of any dividend.', pricePerShare: '10.00', authorizedQuantity: 1000, minQuantity: 10, maxPerInvestor: 500, active: true, ...over });
const sum = async (t: string) => Number((await prisma.$queryRaw<{ s: string }[]>`SELECT COALESCE(SUM(balance),0)::text s FROM "LedgerAccount" WHERE type = ${t}::"LedgerAccountType"`)[0]!.s);

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb(prisma); await seedBasics(prisma); await openMoney(prisma);
  U = await makeAdminAndInvestor(prisma, http);
});
const open = () => http().post('/api/admin/shares/switch').set(A()).send({ enabled: true, reason: 'Client confirmed in writing' }).expect(200);
async function setup() {
  await open();
  const c = (await http().post('/api/admin/share-classes').set(A()).send(cls()).expect(201)).body;
  await fundWallet(app, U.investorUserId, '1000.00');
  return c.id as string;
}
const order = (categoryId: string, quantity: number, token = I()) => http().post('/api/investor/share-orders').set(token).set('Idempotency-Key', key()).send({ categoryId, quantity, acceptTerms: true });
const wallet = async () => (await http().get('/api/investor/wallet').set(I()).expect(200)).body;

describe('shares', () => {
  it('stay closed until switched on, with a reason on record', async () => {
    await http().get('/api/investor/shares/classes').set(I()).expect(403);
    await open();
    expect(await prisma.auditLog.count({ where: { action: 'SHARES_ENABLED' } })).toBe(1);
    await http().post('/api/admin/shares/switch').set(A()).send({ enabled: false }).expect(400);
  });

  it('order, allot: money becomes company equity, certificate on the register, books stay balanced', async () => {
    const id = await setup();
    const o = (await order(id, 50).then((r) => { expect(r.status).toBe(201); return r; })).body;
    expect(o).toMatchObject({ quantity: 50, total: '500.00', status: 'UNDER_REVIEW' });
    expect(await wallet()).toMatchObject({ available: '500.00', reserved: '500.00' });
    await http().post(`/api/admin/share-orders/${o.id}/approve`).set(A()).expect(200);
    await http().post(`/api/admin/share-orders/${o.id}/approve`).set(A()).expect(200); // second click, still once
    expect(await wallet()).toMatchObject({ available: '500.00', reserved: '0.00', invested: '0.00' });
    const mine = (await http().get('/api/investor/shareholdings').set(I()).expect(200)).body;
    expect(mine.holdings[0]).toMatchObject({ shareClass: 'Ordinary', quantity: 50, value: '500.00' });
    expect(mine.certificates[0].certificateNo).toBe(`CERT-${o.reference}`);
    expect((await http().get('/api/admin/share-classes').set(A()).expect(200)).body[0]).toMatchObject({ issuedQuantity: 50, availableQuantity: 950 });
    expect(await sum('SHARE_MONEY')).toBe(500);
    expect(await sum('COMPANY_BANK')).toBe(500);
    expect(await prisma.journalEntry.count({ where: { type: 'SHARE_ISSUED' } })).toBe(1);
    const cash = (await sum('INVESTOR_MONEY_BANK')) + (await sum('CAPITAL_IN_BUSINESS'));
    const owed = (await sum('INVESTOR_AVAILABLE')) + (await sum('INVESTOR_RESERVED')) + (await sum('INVESTOR_INVESTED')) + (await sum('RETURN_POOL'));
    expect(cash).toBe(owed);
  });

  it('refuses more than the wallet, below the minimum, above the personal limit, or more than is left', async () => {
    const id = await setup();
    expect((await order(id, 5)).status).toBe(422);          // below minimum 10
    expect((await order(id, 101)).status).toBe(422);        // RM 1010 > wallet RM 1000
    expect(await wallet()).toMatchObject({ available: '1000.00', reserved: '0.00' });
    await prisma.shareCategory.update({ where: { id }, data: { maxPerInvestor: 60 } });
    expect((await order(id, 61)).status).toBe(422);         // personal limit
    expect((await order(id, 60)).status).toBe(201);
    expect((await order(id, 10)).status).toBe(422);         // 60 pending + 10 > 60
  });

  it('two investors cannot both take the last shares', async () => {
    await open();
    const id = (await http().post('/api/admin/share-classes').set(A()).send(cls({ authorizedQuantity: 100, maxPerInvestor: 100 })).expect(201)).body.id;
    const b = await addInvestor(prisma, http, 'b@example.com', '+60111222333');
    await fundWallet(app, U.investorUserId, '1000.00'); await fundWallet(app, b.userId, '1000.00');
    const [r1, r2] = await Promise.all([order(id, 100), order(id, 100, { Authorization: `Bearer ${b.token}` })]);
    expect([r1.status, r2.status].sort()).toEqual([201, 422]);
  });

  it('reject needs a reason and gives the money back; cancel works while under review', async () => {
    const id = await setup();
    const a = (await order(id, 20)).body; const b = (await order(id, 20)).body;
    await http().post(`/api/admin/share-orders/${a.id}/reject`).set(A()).send({}).expect(400);
    await http().post(`/api/admin/share-orders/${a.id}/reject`).set(A()).send({ note: 'Details do not match' }).expect(200);
    await http().post(`/api/investor/share-orders/${b.id}/cancel`).set(I()).expect(200);
    await http().post(`/api/investor/share-orders/${b.id}/cancel`).set(I()).expect(409);
    expect(await wallet()).toMatchObject({ available: '1000.00', reserved: '0.00' });
    expect(await prisma.shareholding.count()).toBe(0);
  });

  it('price change applies to new orders only and is recorded; the order total is locked', async () => {
    const id = await setup();
    const o = (await order(id, 10)).body;
    await http().post(`/api/admin/share-classes/${id}/price`).set(A()).send({ price: '12.00' }).expect(400);
    await http().post(`/api/admin/share-classes/${id}/price`).set(A()).send({ price: '12.00', reason: 'Board decision 5' }).expect(200);
    expect((await order(id, 10)).body).toMatchObject({ pricePerShare: '12.00', total: '120.00' });
    expect((await http().get('/api/investor/share-orders').set(I()).expect(200)).body.find((x: { id: string }) => x.id === o.id)).toMatchObject({ total: '100.00' });
    await expect(prisma.shareOrder.update({ where: { id: o.id }, data: { quantity: 99 } })).rejects.toThrow(/cannot be edited/);
  });

  it('the register cannot be edited, and the authorised number cannot go below what is issued', async () => {
    const id = await setup();
    const o = (await order(id, 50)).body;
    await http().post(`/api/admin/share-orders/${o.id}/approve`).set(A()).expect(200);
    await expect(prisma.shareRegisterEntry.deleteMany({})).rejects.toThrow(/append-only/);
    await http().put(`/api/admin/share-classes/${id}`).set(A()).send(cls({ authorizedQuantity: 40 })).expect(422);
    expect((await http().get('/api/admin/shareholders').set(A()).expect(200)).body[0]).toMatchObject({ quantity: 50, percentOfIssued: 100 });
  });

  it('only the Super Admin manages shares; another investor never sees my order', async () => {
    const id = await setup();
    const o = (await order(id, 10)).body;
    await http().get('/api/admin/share-orders').set(I()).expect(403);
    const b = await addInvestor(prisma, http, 'c@example.com', '+60111222444');
    await http().post(`/api/investor/share-orders/${o.id}/cancel`).set({ Authorization: `Bearer ${b.token}` }).expect(404);
  });

  it('a dividend is paid only from real recorded profit, once, to each holder by shares held', async () => {
    const id = await setup();
    const o = (await order(id, 50).then((r) => r)).body;
    await http().post(`/api/admin/share-orders/${o.id}/approve`).set(A()).expect(200);
    const pf = (await http().post('/api/admin/proofs').set(A()).attach('file', (await import('./helpers')).PNG, 'p.png').expect(201)).body.key;
    const rec = (await http().post('/api/admin/profit-receipts').set(A()).set('Idempotency-Key', key()).send({ source: 'BUSINESS_ACTIVITY', description: 'Business income for December', amount: '100.00', receivedOn: '2026-12-18', proofKey: pf }).expect(201)).body;
    const body = (over: Record<string, unknown> = {}) => ({ categoryId: id, amountPerShare: '1.0000', recordDate: '2026-12-18', paymentDate: '2026-12-20', receiptId: rec.id, ...over });
    await http().post('/api/admin/dividends').set(A()).send(body({ recordDate: '2099-01-01' })).expect(400);
    await http().post('/api/admin/dividends').set(A()).send(body({ amountPerShare: '3.0000' })).expect(422);   // 50 x 3 = 150 > 100 of real profit
    const d = (await http().post('/api/admin/dividends').set(A()).send(body()).expect(200)).body;               // 50 x 1 = 50
    expect(d).toMatchObject({ total: '50.00', holders: 1 });
    await http().post('/api/admin/dividends').set(A()).send(body({ amountPerShare: '1.2000' })).expect(422);   // only 50 left in the receipt
    expect((await http().get('/api/admin/profit-receipts').set(A()).expect(200)).body[0]).toMatchObject({ remaining: '50.00' });
    const before = (await wallet()).available;
    await http().post(`/api/admin/dividends/${d.id}/pay`).set(A()).expect(200);
    await http().post(`/api/admin/dividends/${d.id}/pay`).set(A()).expect(409);
    expect(Number((await wallet()).available) - Number(before)).toBe(50);
    expect((await http().get('/api/investor/dividends').set(I()).expect(200)).body[0]).toMatchObject({ amount: '50.00', paid: true, quantity: 50 });
    const cash = (await sum('INVESTOR_MONEY_BANK')) + (await sum('CAPITAL_IN_BUSINESS'));
    const owed = (await sum('INVESTOR_AVAILABLE')) + (await sum('INVESTOR_RESERVED')) + (await sum('INVESTOR_INVESTED')) + (await sum('RETURN_POOL'));
    expect(cash).toBe(owed);
    await http().post('/api/admin/dividends').set(I()).send(body()).expect(403);
  });
});
