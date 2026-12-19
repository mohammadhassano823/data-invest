import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { addInvestor, createApp, fundWallet, loginAs, makeAdminAndInvestor, openMoney, planBody, resetDb, seedBasics, STRONG } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let U: Awaited<ReturnType<typeof makeAdminAndInvestor>>;
const A = () => ({ Authorization: `Bearer ${U.adminToken}` });
const I = () => ({ Authorization: `Bearer ${U.investorToken}` });

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => { await resetDb(prisma); await seedBasics(prisma); await openMoney(prisma); U = await makeAdminAndInvestor(prisma, http); });

describe('money records, agent views, share documents, notifications', () => {
  it('a correction needs a reason, never feeds the return pool, and a reversal puts it back', async () => {
    await fundWallet(app, U.investorUserId, '50.00');
    const body = { fromType: 'INVESTOR_AVAILABLE', fromUserId: U.investorUserId, toType: 'FEE_INCOME', amount: '5.00', reason: 'Wrong fee charged earlier' };
    await http().post('/api/admin/ledger/correction').set(A()).send({ ...body, reason: 'short' }).expect(400);
    await http().post('/api/admin/ledger/correction').set(A()).send({ ...body, toType: 'RETURN_POOL', toUserId: undefined }).expect(400);
    await http().post('/api/admin/ledger/correction').set(A()).send({ fromType: 'INVESTOR_MONEY_BANK', toType: 'COMPANY_BANK', amount: '1.00', reason: 'Moving cash by hand' }).expect(400);
    await http().post('/api/admin/ledger/correction').set(I()).send(body).expect(403);
    await http().post('/api/admin/ledger/correction').set(A()).send({ ...body, amount: '500.00' }).expect(422); // would go below zero
    const ok = (await http().post('/api/admin/ledger/correction').set(A()).send(body).expect(200)).body;
    const list = (await http().get('/api/admin/ledger?type=CORRECTION').set(A()).expect(200)).body.rows;
    expect(list).toHaveLength(1); expect(list[0].reference).toBe(ok.reference); expect(list[0].amount).toBe('5.00');
    await http().post(`/api/admin/ledger/${list[0].id}/reverse`).set(A()).send({ reason: 'Correction was a mistake' }).expect(200);
    await http().post(`/api/admin/ledger/${list[0].id}/reverse`).set(A()).send({ reason: 'Trying to do it twice' }).expect(422);
    const w = (await http().get('/api/investor/wallet').set(I()).expect(200)).body;
    expect(Number(w.available)).toBe(50);
    expect((await http().get('/api/admin/ledger/export.csv').set(A()).expect(200)).text).toContain('Money'.length ? 'Reference' : '');
  });

  it('an agent sees hidden contact details, own customers only, performance by month and customer investments', async () => {
    const pw = (await prisma.user.findUniqueOrThrow({ where: { email: 'inv@example.com' } })).passwordHash;
    const au = await prisma.user.create({ data: { email: 'ag@example.com', phone: '+60111000999', passwordHash: pw, role: 'AGENT', emailVerifiedAt: new Date(), agent: { create: { fullName: 'Agent One', country: 'MY', status: 'APPROVED', referralCode: 'AGTEST01' } } }, include: { agent: true } });
    await prisma.investor.update({ where: { id: U.investorId }, data: { agentId: au.agent!.id } });
    const AG = { Authorization: `Bearer ${await loginAs(http, 'ag@example.com', STRONG)}` };
    const list = (await http().get('/api/agent/investors').set(AG).expect(200)).body;
    expect(list).toHaveLength(1); expect(list[0].email).not.toContain('inv@example.com'); expect(list[0].phone).toContain('\u2022\u2022');
    const perf = (await http().get('/api/agent/performance').set(AG).expect(200)).body;
    expect(perf[0]).toMatchObject({ registrations: 1 });
    expect(Array.isArray((await http().get('/api/agent/investments').set(AG).expect(200)).body)).toBe(true);
    const s = (await http().get('/api/agent/summary').set(AG).expect(200)).body;
    expect(s).toMatchObject({ customers: 1, activeInvestments: 0 });
    await http().get('/api/agent/performance').set(I()).expect(403);
  });

  it('share documents: public info is empty while shares are off; a certificate opens only for its holder', async () => {
    expect((await http().get('/api/public/shares').expect(200)).body).toMatchObject({ enabled: false, classes: [] });
    const cat = await prisma.shareCategory.create({ data: { name: 'Ordinary', rights: 'One vote per share', pricePerShare: 10, authorizedQuantity: 1000, active: true } });
    await prisma.shareRegisterEntry.create({ data: { certificateNo: 'CERT-X1', categoryId: cat.id, investorId: U.investorId, type: 'ISSUE', quantity: 10, pricePerShare: 10 } });
    const pdf = await http().get('/api/investor/shares/certificates/CERT-X1').set(I()).buffer().parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    const other = await addInvestor(prisma, http, 'o2@example.com', '+60111777888');
    await http().get('/api/investor/shares/certificates/CERT-X1').set({ Authorization: `Bearer ${other.token}` }).expect(404);
    await http().get('/api/investor/shares/statement').set(I()).expect(200);
    const csv = await http().get('/api/admin/share-register.csv').set(A());
    expect(csv.status).toBe(200);
    await prisma.shareholding.create({ data: { investorId: U.investorId, categoryId: cat.id, quantity: 10 } });
    await prisma.shareCategory.update({ where: { id: cat.id }, data: { issuedQuantity: 10 } });
    expect((await http().get('/api/admin/share-register.csv').set(A()).expect(200)).text).toContain('Inv One');
  });

  it('notifications can be filtered by unread and type', async () => {
    await prisma.notification.createMany({ data: [{ userId: U.investorUserId, type: 'KYC', title: 'a', message: 'a' }, { userId: U.investorUserId, type: 'DEPOSIT', title: 'b', message: 'b', readAt: new Date() }] });
    expect((await http().get('/api/notifications?unread=1').set(I()).expect(200)).body.items).toHaveLength(1);
    expect((await http().get('/api/notifications?type=DEPOSIT').set(I()).expect(200)).body.items).toHaveLength(1);
  });
});
