import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { addInvestor, createApp, makeAdminAndInvestor, PNG, resetDb, seedBasics } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let admin: { Authorization: string };

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb(prisma); await seedBasics(prisma);
  const U = await makeAdminAndInvestor(prisma, http);
  admin = { Authorization: `Bearer ${U.adminToken}` };
});

async function newcomer(email: string, phone: string) {
  const p = await addInvestor(prisma, http, email, phone);
  await prisma.investor.update({ where: { id: p.investorId }, data: { kycStatus: 'NOT_SUBMITTED' } });
  return { ...p, h: { Authorization: `Bearer ${p.token}` } };
}
async function up(h: { Authorization: string }) {
  return (await http().post('/api/investor/kyc/upload').set(h).attach('file', PNG, 'id.png').expect(201)).body.key as string;
}
async function body(h: { Authorization: string }, idNumber = '900101-14-5566') {
  return { legalName: 'Aminah Binti Ali', idType: 'NRIC', idNumber, dateOfBirth: '1990-01-01', address: '12 Jalan Bukit, Kuala Lumpur',
    documents: [{ type: 'ID_FRONT', key: await up(h) }, { type: 'ID_BACK', key: await up(h) }, { type: 'SELFIE', key: await up(h) }] };
}

describe('KYC', () => {
  it('submit, admin approves, investor becomes APPROVED; ID is never shown in full', async () => {
    const a = await newcomer('a@example.com', '+60111000001');
    await http().post('/api/investor/kyc').set(a.h).send(await body(a.h)).expect(200);
    expect((await http().get('/api/investor/kyc').set(a.h).expect(200)).body.status).toBe('SUBMITTED');
    await http().post('/api/investor/kyc').set(a.h).send(await body(a.h)).expect(409);
    const list = (await http().get('/api/admin/kyc').set(admin).expect(200)).body;
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain('900101');
    await http().post(`/api/admin/kyc/${list[0].id}/approve`).set(admin).send({}).expect(200);
    await http().post(`/api/admin/kyc/${list[0].id}/approve`).set(admin).send({}).expect(409);
    expect((await http().get('/api/investor/kyc').set(a.h).expect(200)).body.status).toBe('APPROVED');
    const row = await prisma.kycSubmission.findFirstOrThrow();
    expect(row.idNumberEnc).not.toContain('900101');
    expect(row.idNumberLast4).toBe('5566');
  });

  it('rejection needs a reason, then the investor can send again', async () => {
    const a = await newcomer('b@example.com', '+60111000002');
    await http().post('/api/investor/kyc').set(a.h).send(await body(a.h)).expect(200);
    const id = (await prisma.kycSubmission.findFirstOrThrow()).id;
    await http().post(`/api/admin/kyc/${id}/reject`).set(admin).send({}).expect(400);
    await http().post(`/api/admin/kyc/${id}/reject`).set(admin).send({ note: 'Photo is blurry' }).expect(200);
    expect((await http().get('/api/investor/kyc').set(a.h).expect(200)).body).toMatchObject({ status: 'REJECTED', note: 'Photo is blurry' });
    await http().post('/api/investor/kyc').set(a.h).send(await body(a.h)).expect(200);
    expect((await prisma.kycSubmission.count())).toBe(2);
  });

  it('the same ID number cannot be approved on a second account', async () => {
    const a = await newcomer('c@example.com', '+60111000003');
    const b = await newcomer('d@example.com', '+60111000004');
    await http().post('/api/investor/kyc').set(a.h).send(await body(a.h)).expect(200);
    await http().post('/api/investor/kyc').set(b.h).send(await body(b.h, '900101 14 5566')).expect(200);
    const [first, second] = await prisma.kycSubmission.findMany({ orderBy: { submittedAt: 'asc' } });
    await http().post(`/api/admin/kyc/${first!.id}/approve`).set(admin).send({}).expect(200);
    expect((await http().get(`/api/admin/kyc/${second!.id}`).set(admin).expect(200)).body.duplicateIdentity).toBe(true);
    expect((await http().post(`/api/admin/kyc/${second!.id}/approve`).set(admin).send({}).expect(409)).body.code).toBe('DUPLICATE_IDENTITY');
  });

  it('refuses under-18s, missing documents and other people\'s files', async () => {
    const a = await newcomer('e@example.com', '+60111000005');
    const b = await newcomer('f@example.com', '+60111000006');
    const ok = await body(a.h);
    await http().post('/api/investor/kyc').set(a.h).send({ ...ok, dateOfBirth: '2015-01-01' }).expect(400);
    await http().post('/api/investor/kyc').set(a.h).send({ ...ok, documents: ok.documents.slice(0, 2) }).expect(400);
    await http().post('/api/investor/kyc').set(b.h).send(ok).expect(400);
  });

  it('investors cannot reach the admin review', async () => {
    const a = await newcomer('g@example.com', '+60111000007');
    await http().get('/api/admin/kyc').set(a.h).expect(403);
  });
});
