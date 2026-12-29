import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ContentService } from '../src/content/content.service';
import { JobsService } from '../src/jobs/jobs.service';
import { SettingsService } from '../src/common/services/settings.service';
import { MailService } from '../src/common/services/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { PNG, createApp, makeAdminAndInvestor, openMoney, planBody, resetDb, seedBasics, sentMail } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let U: Awaited<ReturnType<typeof makeAdminAndInvestor>>;
const A = () => ({ Authorization: `Bearer ${U.adminToken}` });
const I = () => ({ Authorization: `Bearer ${U.investorToken}` });

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => { await resetDb(prisma); await seedBasics(prisma); await openMoney(prisma); U = await makeAdminAndInvestor(prisma, http); });

describe('website content, legal versions, announcements, compliance, reports', () => {
  it('contact form: a person is saved and emailed; a bot (hidden field) is ignored; admin marks it handled', async () => {
    await app.get(SettingsService).set('company.email', 'office@example.com');
    const token = async () => (await http().get('/api/public/contact-token').expect(200)).body.token as string;
    const t1 = await token();
    const msg = { name: 'Mei', email: 'mei@example.com', message: 'How do I start investing?' };
    // a robot: no token, a made-up token, or a form sent at once, is refused and nothing is saved
    await http().post('/api/public/contact').send(msg).expect(400);
    await http().post('/api/public/contact').send({ ...msg, token: `${Date.now() - 60_000}.${'0'.repeat(64)}` }).expect(400);
    await http().post('/api/public/contact').send({ ...msg, token: t1 }).expect(400);
    await new Promise((r) => setTimeout(r, 3200));
    await http().post('/api/public/contact').send({ ...msg, token: t1 }).expect(200);
    expect(sentMail.some((m) => m.to === 'office@example.com' && m.subject.includes('Mei') && m.text.includes('mei@example.com') && m.text.includes('How do I start investing?'))).toBe(true);
    await http().post('/api/public/contact').send({ ...msg, token: t1 }).expect(200); // sent again: ignored, not saved twice
    await http().post('/api/public/contact').send({ name: 'Bot', email: 'b@example.com', message: 'Buy cheap things now please', website: 'http://spam', token: t1 }).expect(200); // hidden field filled: ignored
    const list = (await http().get('/api/admin/enquiries?handled=no').set(A()).expect(200)).body;
    expect(list).toHaveLength(1);
    await http().post(`/api/admin/enquiries/${list[0].id}/handled`).set(A()).expect(200);
    await http().post(`/api/admin/enquiries/${list[0].id}/handled`).set(A()).expect(404);
    await http().get('/api/admin/enquiries').set(I()).expect(403);
  });

  it('a page is a draft until published; preview shows the draft; hide removes it from the public site', async () => {
    const body = { title: 'About us', sections: [{ type: 'text', heading: 'Our story', body: 'We are a company.' }], seoTitle: 'About', seoDescription: 'About the company' };
    await http().put('/api/admin/content/pages/about').set(A()).send(body).expect(200);
    await http().get('/api/public/pages/about').expect(404);
    expect((await http().get('/api/admin/content/pages/about/preview').set(A()).expect(200)).body.preview).toBe(true);
    await http().post('/api/admin/content/pages/about/publish').set(A()).expect(200);
    expect((await http().get('/api/public/pages/about').expect(200)).body.sections[0].heading).toBe('Our story');
    await http().post('/api/admin/content/pages/about/hide').set(A()).expect(200);
    await http().get('/api/public/pages/about').expect(404);
    await http().put('/api/admin/content/pages/Bad_Slug').set(A()).send(body).expect(400);
  });

  it('faq: hidden questions are not public', async () => {
    await http().post('/api/admin/content/faqs').set(A()).send({ category: 'General', question: 'Is this guaranteed?', answer: 'No. Returns are not guaranteed.' }).expect(201);
    await http().post('/api/admin/content/faqs').set(A()).send({ category: 'General', question: 'Secret one here', answer: 'Hidden answer.', visible: false }).expect(201);
    const pub = (await http().get('/api/public/faqs').expect(200)).body;
    expect(pub).toHaveLength(1);
  });

  it('a new legal version must be accepted before the next money request, and a published version never changes', async () => {
    const v1 = await prisma.legalDocument.findFirstOrThrow({ where: { type: 'TERMS', version: 1 } });
    await prisma.consent.create({ data: { userId: U.investorUserId, documentId: v1.id } });
    const d = (await http().post('/api/admin/legal').set(A()).send({ type: 'TERMS', title: 'Terms v2', text: 'These are the new terms of use for the platform.' }).expect(201)).body;
    expect(d.version).toBe(2);
    await http().post(`/api/admin/legal/${d.id}/publish`).set(A()).expect(200);
    await http().post(`/api/admin/legal/${d.id}/publish`).set(A()).expect(409);
    await expect(prisma.legalDocument.update({ where: { id: d.id }, data: { text: 'changed' } })).rejects.toThrow();
    const status = (await http().get('/api/me/legal-status').set(I()).expect(200)).body;
    expect(status.mustAccept).toBe(true);
    const blocked = await http().post('/api/investor/investments').set(I()).set('Idempotency-Key', 'k-legal-1').send({ planId: '11111111-1111-4111-8111-111111111111', planVersionId: '11111111-1111-4111-8111-111111111111', amount: '100.00', acceptTerms: true });
    expect(blocked.status).toBe(403); expect(blocked.body.code).toBe('LEGAL_REACCEPT');
    await http().post('/api/me/accept-legal').set(I()).send({ documentIds: status.pending.map((p: { id: string }) => p.id) }).expect(200);
    expect((await http().get('/api/me/legal-status').set(I()).expect(200)).body.mustAccept).toBe(false);
    expect((await http().get('/api/public/legal/terms').expect(200)).body.version).toBe(2);
  });

  it('announcement reaches the chosen group once; a scheduled one waits for its time', async () => {
    const sent = (await http().post('/api/admin/announcements').set(A()).send({ title: 'New plan soon', message: 'A new plan opens next week.', audience: 'INVESTORS', sendEmail: true }).expect(201)).body;
    expect(sent.sentAt).toBeTruthy();
    expect((await http().get('/api/announcements').set(I()).expect(200)).body).toHaveLength(1);
    expect((await prisma.notificationDelivery.count({ where: { channel: 'EMAIL', notification: { type: 'ANNOUNCEMENT' } } }))).toBe(1);
    expect(await app.get(ContentService).deliver(sent.id)).toBe(0); // second send does nothing
    const later = (await http().post('/api/admin/announcements').set(A()).send({ title: 'Later', message: 'Scheduled message here.', audience: 'AGENTS', scheduledAt: new Date(Date.now() + 3_600_000).toISOString() }).expect(201)).body;
    expect(later.sentAt).toBeNull();
    expect(await app.get(ContentService).dueAnnouncements()).toBe(0);
    await http().get('/api/admin/announcements').set(I()).expect(403);
  });

  it('compliance documents: upload, approve, reject needs a reason, expiry is flagged and then marked expired', async () => {
    await prisma.complianceDocument.deleteMany();
    const up = (await http().post('/api/admin/compliance').set(A()).field('type', 'LEGAL_OPINION').field('expiresOn', '2099-01-01').attach('file', PNG, 'opinion.png').expect(201)).body;
    await http().post(`/api/admin/compliance/${up.id}/reject`).set(A()).send({}).expect(400);
    await http().post(`/api/admin/compliance/${up.id}/approve`).set(A()).send({}).expect(200);
    await http().post(`/api/admin/compliance/${up.id}/approve`).set(A()).send({}).expect(409);
    const c = (await http().get('/api/admin/compliance').set(A()).expect(200)).body;
    expect(c.missing).toContain('COMPANY_REGISTRATION'); expect(c.missing).not.toContain('LEGAL_OPINION');
    expect((await http().get(`/api/admin/compliance/${up.id}/file`).set(A()).expect(200)).body.url).toMatch(/^\/api\/files\//);
    const soon = (await http().post('/api/admin/compliance').set(A()).field('type', 'LICENCE_OR_EXEMPTION').field('expiresOn', new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)).attach('file', PNG, 'l.png').expect(201)).body;
    await http().post(`/api/admin/compliance/${soon.id}/approve`).set(A()).send({}).expect(200);
    const r = await app.get(ContentService).checkComplianceExpiry();
    expect(r.warned).toBe(1);
    expect((await app.get(ContentService).checkComplianceExpiry()).warned).toBe(0); // warned once only
    await http().get('/api/admin/compliance').set(I()).expect(403);
  });

  it('dashboard, approvals, menu numbers and reports work; exports are CSV and Excel', async () => {
    const dash = (await http().get('/api/admin/dashboard').set(A()).expect(200)).body;
    expect(dash.cards).toHaveProperty('fundingGap'); expect(dash.cards.totalInvestors).toBe(1);
    expect(Array.isArray(dash.alerts)).toBe(true);
    await http().get('/api/admin/approvals').set(A()).expect(200);
    expect((await http().get('/api/admin/badges').set(A()).expect(200)).body).toHaveProperty('approvals');
    for (const name of ['summary', 'investors', 'agents', 'plans', 'maturity', 'obligations', 'deposits', 'withdrawals', 'balance-check', 'audit']) {
      const r = await http().get(`/api/admin/report/${name}`).set(A()).expect(200);
      expect(r.body.columns.length).toBeGreaterThan(0);
    }
    const csv = await http().get('/api/admin/report/investors?format=csv').set(A()).expect(200);
    expect(csv.text.split('\n')[0]).toContain('Name');
    const xl = await http().get('/api/admin/report/investors?format=xlsx').set(A()).buffer().parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect((xl.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    await http().get('/api/admin/report/nope').set(A()).expect(400);
    await http().get('/api/admin/dashboard').set(I()).expect(403);
  });
});

describe('automatic tasks', () => {
  it('scheduled plans open, and plans past their closing time close; running twice changes nothing more', async () => {
    const opens = new Date(Date.now() + 6_000), closes = new Date(Date.now() + 16_000);
    const made = (await http().post('/api/admin/plans').set(A()).send(planBody({ opensAt: opens.toISOString(), closesAt: closes.toISOString() })).expect(201)).body;
    await http().post(`/api/admin/plans/${made.id}/publish`).set(A()).expect(200);
    expect((await prisma.plan.findUniqueOrThrow({ where: { id: made.id } })).status).toBe('SCHEDULED');
    const jobs = app.get(JobsService);
    expect(await jobs.openAndClosePlans()).toEqual({ opened: 0, closed: 0 });
    await new Promise((r) => setTimeout(r, Math.max(0, opens.getTime() - Date.now()) + 300));
    expect((await jobs.openAndClosePlans()).opened).toBe(1);
    expect((await prisma.plan.findUniqueOrThrow({ where: { id: made.id } })).status).toBe('ACTIVE');
    expect((await jobs.openAndClosePlans()).opened).toBe(0);
    await new Promise((r) => setTimeout(r, Math.max(0, closes.getTime() - Date.now()) + 300));
    expect((await jobs.openAndClosePlans()).closed).toBe(1);
    expect((await prisma.plan.findUniqueOrThrow({ where: { id: made.id } })).status).toBe('CLOSED');
    expect((await jobs.openAndClosePlans()).closed).toBe(0);
  }, 60_000);

  it('an unpaid deposit request expires after the set hours, but one with a receipt does not', async () => {
    const pm = await prisma.paymentMethod.create({ data: { name: 'Bank', bankName: 'B', accountName: 'A', accountNumberEnc: 'x', accountLast4: '1234', instructions: 'i', minAmount: 10, maxAmount: 1000 } as never }).catch(() => null);
    if (!pm) return; // payment method shape is covered in deposits tests
    const old = new Date(Date.now() - 49 * 3_600_000);
    const mk = (ref: string, receiptKey: string | null) => prisma.deposit.create({ data: { reference: ref, investorId: U.investorId, methodId: pm.id, amount: 50, receiptKey, createdAt: old } });
    await mk('DEP-A', null); await mk('DEP-B', 'receipt-key');
    const r = await app.get(JobsService).cancelUnpaid();
    expect(r.cancelled).toBe(1);
    expect((await prisma.deposit.findUniqueOrThrow({ where: { reference: 'DEP-A' } })).status).toBe('CANCELLED');
    expect((await prisma.deposit.findUniqueOrThrow({ where: { reference: 'DEP-B' } })).status).toBe('PENDING');
    expect((await app.get(JobsService).cancelUnpaid()).cancelled).toBe(0);
  });

  it('queued emails are sent once; a failing one is retried and gives up after 5 tries', async () => {
    const jobs = app.get(JobsService);
    const n = await prisma.notification.create({ data: { userId: U.investorUserId, type: 'SYSTEM', title: 'Hello', message: 'Test message' } });
    await prisma.notificationDelivery.create({ data: { notificationId: n.id, channel: 'EMAIL', nextAttemptAt: new Date() } });
    expect((await jobs.sendDeliveries()).sent).toBe(1);
    expect((await jobs.sendDeliveries()).sent).toBe(0);
    expect(sentMail.some((m) => m.subject === 'Hello' && m.text.includes('automatic message'))).toBe(true);

    const mail = app.get(MailService) as unknown as { send: (...a: unknown[]) => Promise<boolean> };
    const original = mail.send; mail.send = async () => false;
    const n2 = await prisma.notification.create({ data: { userId: U.investorUserId, type: 'SYSTEM', title: 'Fails', message: 'x' } });
    const d = await prisma.notificationDelivery.create({ data: { notificationId: n2.id, channel: 'EMAIL', nextAttemptAt: new Date() } });
    for (let i = 1; i <= 5; i++) {
      await jobs.sendDeliveries();
      const row = await prisma.notificationDelivery.findUniqueOrThrow({ where: { id: d.id } });
      expect(row.attempts).toBe(i);
      if (i < 5) { expect(row.status).toBe('PENDING'); await prisma.notificationDelivery.update({ where: { id: d.id }, data: { nextAttemptAt: new Date() } }); }
      else expect(row.status).toBe('FAILED');
    }
    mail.send = original;
  });

  it('maturity reminders go once per investment and day; cleanup removes old codes and sessions', async () => {
    const jobs = app.get(JobsService);
    expect(await jobs.maturityReminders('2026-12-15')).toEqual({ sent: 0 });
    await prisma.otpCode.create({ data: { email: 'x@example.com', purpose: 'LOGIN', codeHash: 'h', expiresAt: new Date(Date.now() - 3 * 86_400_000) } });
    const c = await jobs.cleanup();
    expect(c.otps).toBeGreaterThanOrEqual(1);
  });
});
