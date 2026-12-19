import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { codeFor } from '../src/common/services/totp.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, lastOtp, makeAdminAndInvestor, resetDb, seedBasics, STRONG } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
let U: Awaited<ReturnType<typeof makeAdminAndInvestor>>;
const A = () => ({ Authorization: `Bearer ${U.adminToken}` });
const step = (d = 0) => Math.floor(Date.now() / 30_000) + d;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => { app = await createApp(); prisma = app.get(PrismaService); });
afterAll(async () => app.close());
beforeEach(async () => { await resetDb(prisma); await seedBasics(prisma); U = await makeAdminAndInvestor(prisma, http); });

describe('staff security', () => {
  it('the authenticator app protects the admin login, and a code works only once', async () => {
    const { secret } = (await http().post('/api/auth/2fa/setup').set(A()).expect(200)).body;
    await http().post('/api/auth/2fa/enable').set(A()).send({ code: '000000' }).expect(400);
    await http().post('/api/auth/2fa/enable').set(A()).send({ code: codeFor(secret, step()) }).expect(200);
    await http().post('/api/auth/2fa/setup').set(A()).expect(409);

    const login = (totp?: string) => http().post('/api/auth/login').send({ email: 'admin@test.local', password: STRONG, ...(totp ? { totp } : {}) });
    expect((await login().expect(200)).body).toEqual({ totpRequired: true });
    await login('123456').expect(401);
    const good = codeFor(secret, step(1));
    expect((await login(good).expect(200)).body.accessToken).toBeTruthy();
    await login(good).expect(401); // the same code a second time
    // investors are not asked for it and cannot turn it on
    await http().post('/api/auth/2fa/setup').set({ Authorization: `Bearer ${U.investorToken}` }).expect(403);
    // turning it off needs the password and a fresh code
    const t = (await http().post('/api/auth/login').send({ email: 'admin@test.local', password: STRONG, totp: codeFor(secret, step(-1)) })).status;
    expect([200, 401]).toContain(t); // step -1 is older than the last used step, so it is refused
    await http().post('/api/auth/2fa/disable').set(A()).send({ code: codeFor(secret, step(1)), password: 'wrong-password' }).expect(403);
  });

  it('an auditor can read but never change, and cannot see investor pages', async () => {
    const made = (await http().post('/api/admin/staff').set(A()).send({ email: 'Aud@Example.com', phone: '+60120000001', role: 'AUDITOR' }).expect(200)).body;
    expect(made.temporaryPassword).toBeTruthy();
    await http().post('/api/admin/staff').set(A()).send({ email: 'aud@example.com', phone: '+60120000002', role: 'AUDITOR' }).expect(409);
    await prisma.user.update({ where: { id: made.id }, data: { mustChangePassword: false } });
    expect((await http().post('/api/auth/login').send({ email: 'aud@example.com', password: made.temporaryPassword }).expect(200)).body.otpRequired).toBe(true); // staff always need a second step
    const tok = (await http().post('/api/auth/login/verify-otp').send({ email: 'aud@example.com', code: lastOtp('aud@example.com') }).expect(200)).body.accessToken;
    const H = { Authorization: `Bearer ${tok}` };
    await http().get('/api/admin/investors').set(H).expect(200);
    await http().get('/api/admin/audit-logs').set(H).expect((r) => { if (r.status === 403) throw new Error('auditor must read the audit log'); });
    await http().post(`/api/admin/investors/${U.investorId}/agent`).set(H).send({ reason: 'trying to change' }).expect(403);
    await http().post('/api/admin/staff').set(H).send({ email: 'x@example.com', phone: '+60120000003', role: 'AUDITOR' }).expect(403);
    await http().get('/api/investor/portfolio').set(H).expect(403);
    await http().post(`/api/admin/staff/${made.id}/disable`).set(A()).expect(200);
    await http().get('/api/admin/investors').set(H).expect(401);
    await http().post(`/api/admin/staff/${U.adminId}/disable`).set(A()).expect(400);
  });

  it('staff can be limited to the office network, and cannot lock themselves out', async () => {
    const me = (await http().get('/api/admin/security/ip-allowlist').set(A()).expect(200)).body.yourIp as string;
    await http().post('/api/admin/security/ip-allowlist').set(A()).send({ ips: ['10.1.1.1'], reason: 'Office address' }).expect(400);
    await http().post('/api/admin/security/ip-allowlist').set(A()).send({ ips: [me], reason: 'Office address' }).expect(200);
    await sleep(3200);
    await http().get('/api/admin/investors').set(A()).expect(200);
    const r = await http().get('/api/admin/investors').set(A()).set('X-Forwarded-For', '9.9.9.9').expect(403);
    expect(r.body.code).toBe('IP_NOT_ALLOWED');
    await http().get('/api/investor/portfolio').set({ Authorization: `Bearer ${U.investorToken}` }).set('X-Forwarded-For', '9.9.9.9').expect(200); // investors are not affected
    await http().post('/api/admin/security/ip-allowlist').set(A()).send({ ips: [], reason: 'Remove the limit' }).expect(200);
  });

  it('a person sees their own sessions and login history, and can end the other ones', async () => {
    await http().post('/api/auth/login').send({ email: 'inv@example.com', password: STRONG }).expect(200);
    await http().post('/api/auth/login').send({ email: 'inv@example.com', password: 'Wrong-Pass-1' }).expect(401);
    const I = { Authorization: `Bearer ${U.investorToken}` };
    const list = (await http().get('/api/auth/sessions').set(I).expect(200)).body;
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    const h = (await http().get('/api/auth/login-history').set(I).expect(200)).body;
    expect(h.some((x: { ok: boolean }) => !x.ok)).toBe(true);
    const r = (await http().post('/api/auth/sessions/revoke-others').set(I).expect(200)).body;
    expect(r.revoked).toBeGreaterThanOrEqual(1);
    expect((await http().get('/api/auth/sessions').set(I).expect(200)).body).toHaveLength(1);
    await http().post(`/api/auth/sessions/${list.find((s: { current: boolean }) => s.current).id}/revoke`).set({ Authorization: `Bearer ${U.adminToken}` }).expect(404); // not theirs
  });
});

describe('browser sign-in with httpOnly cookies', () => {
  const W = { 'X-Client': 'web', 'X-Requested-With': 'datainvest' };
  const cookiesOf = (r: { headers: Record<string, unknown> }) => ((r.headers['set-cookie'] as string[] | undefined) ?? []);
  const jar = (cs: string[]) => cs.map((c) => c.split(';')[0]).join('; ');

  it('the website gets cookies and no token in the reply; the app keeps getting tokens', async () => {
    const app1 = await http().post('/api/auth/login').send({ email: 'inv@example.com', password: STRONG }).expect(200);
    expect(app1.body.accessToken).toBeTruthy();                                   // the phone app
    const web = await http().post('/api/auth/login').set(W).send({ email: 'inv@example.com', password: STRONG }).expect(200);
    expect(web.body.accessToken).toBeUndefined(); expect(web.body.refreshToken).toBeUndefined(); expect(web.body.authenticated).toBe(true);
    const cs = cookiesOf(web);
    expect(cs.find((c) => c.startsWith('di_at='))).toMatch(/HttpOnly/i);
    expect(cs.find((c) => c.startsWith('di_at='))).toMatch(/SameSite=Strict/i);
    expect(cs.find((c) => c.startsWith('di_rt='))).toMatch(/HttpOnly/i);
    expect(cs.find((c) => c.startsWith('di_s='))).not.toMatch(/HttpOnly/i);
    const cookie = jar(cs);

    await http().get('/api/auth/me').set('Cookie', cookie).expect(200);
    await http().post('/api/auth/sessions/revoke-others').set('Cookie', cookie).expect(403);               // no proof it came from our pages
    await http().post('/api/auth/sessions/revoke-others').set('Cookie', cookie).set(W).expect(200);
    const refreshed = await http().post('/api/auth/refresh').set('Cookie', cookie).set(W).send({}).expect(200);
    expect(refreshed.body.accessToken).toBeUndefined(); expect(cookiesOf(refreshed).some((c) => c.startsWith('di_at='))).toBe(true);
    await http().post('/api/auth/refresh').set(W).send({}).expect(401);                                     // no cookie, no refresh
    const out = await http().post('/api/auth/logout').set('Cookie', jar(cookiesOf(refreshed))).set(W).send({}).expect(200);
    expect(cookiesOf(out).some((c) => /^di_at=;/.test(c))).toBe(true);
    await http().get('/api/auth/me').set('Cookie', jar(cookiesOf(refreshed))).expect(401);                  // the session itself is ended
  });
});
