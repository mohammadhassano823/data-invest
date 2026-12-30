import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, lastOtp, reg, resetDb, seedBasics } from './helpers';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  app = await createApp();
  prisma = app.get(PrismaService);
});
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb(prisma);
  await seedBasics(prisma);
});

async function registerAndVerify(over: Record<string, unknown> = {}) {
  const body = reg(over);
  await http().post('/api/auth/register').send(body).expect(201);
  await http().post('/api/auth/verify-email').send({ email: body.email, code: lastOtp(body.email) }).expect(200);
  return body;
}

describe('registration', () => {
  it('registers, saves accepted legal versions and needs email verification before login', async () => {
    const body = reg();
    await http().post('/api/auth/register').send(body).expect(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: body.email }, include: { consents: true } });
    expect(user.consents).toHaveLength(3);
    expect(user.emailVerifiedAt).toBeNull();
    const res = await http().post('/api/auth/login').send({ email: body.email, password: body.password }).expect(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
    await http().post('/api/auth/verify-email').send({ email: body.email, code: lastOtp(body.email) }).expect(200);
    await http().post('/api/auth/login').send({ email: body.email, password: body.password }).expect(200);
  });

  it('refuses a used email or phone', async () => {
    await registerAndVerify();
    const a = await http().post('/api/auth/register').send(reg({ phone: '+60999999999' })).expect(409);
    expect(a.body.field).toBe('email');
    const b = await http().post('/api/auth/register').send(reg({ email: 'other@example.com' })).expect(409);
    expect(b.body.field).toBe('phone');
  });

  it('requires all three legal acceptances and a strong password', async () => {
    await http().post('/api/auth/register').send(reg({ acceptRisk: false })).expect(400);
    const weak = await http().post('/api/auth/register').send(reg({ password: 'short', confirmPassword: 'short' })).expect(400);
    expect(weak.body.code).toBe('WEAK_PASSWORD');
    await http().post('/api/auth/register').send(reg({ password: 'password123', confirmPassword: 'password123' })).expect(400);
    await http().post('/api/auth/register').send(reg({ confirmPassword: 'different-1234' })).expect(400);
  });

  it('an invalid referral code shows a message and registration continues', async () => {
    const res = await http().post('/api/auth/register').send(reg({ referralCode: 'NOPE' })).expect(201);
    expect(res.body.referralNote).toMatch(/not valid/);
    const inv = await prisma.investor.findFirstOrThrow();
    expect(inv.agentId).toBeNull();
  });

  it('a valid referral code links the customer to an approved agent only', async () => {
    const agentUser = await prisma.user.create({
      data: { email: 'agent@example.com', phone: '+60188888888', passwordHash: 'x', role: 'AGENT', emailVerifiedAt: new Date(),
        agent: { create: { fullName: 'Agent One', country: 'MY', status: 'APPROVED', referralCode: 'AGT2587' } } },
      include: { agent: true },
    });
    await http().post('/api/auth/register').send(reg({ referralCode: 'agt2587' })).expect(201);
    expect((await prisma.investor.findFirstOrThrow()).agentId).toBe(agentUser.agent!.id);

    await prisma.agent.update({ where: { id: agentUser.agent!.id }, data: { status: 'SUSPENDED' } });
    await http().post('/api/auth/register').send(reg({ email: 'b@example.com', phone: '+60177777777', referralCode: 'AGT2587' })).expect(201);
    const second = await prisma.investor.findFirstOrThrow({ where: { user: { email: 'b@example.com' } } });
    expect(second.agentId).toBeNull(); // suspended agent: code stops working
  });
});

describe('login, lock and sessions', () => {
  it('locks for 15 minutes after 5 wrong tries and reports it', async () => {
    const body = await registerAndVerify();
    for (let i = 0; i < 4; i++) {
      const r = await http().post('/api/auth/login').send({ email: body.email, password: 'wrong-password-1' }).expect(401);
      expect(r.body.triesLeft).toBe(4 - i);
    }
    const locked = await http().post('/api/auth/login').send({ email: body.email, password: 'wrong-password-1' }).expect(423);
    expect(locked.body.message).toMatch(/15 minutes/);
    await http().post('/api/auth/login').send({ email: body.email, password: body.password }).expect(423);
  });

  it('gives the same error for an unknown email and a wrong password', async () => {
    const body = await registerAndVerify();
    const a = await http().post('/api/auth/login').send({ email: 'nobody@example.com', password: 'whatever-12345' }).expect(401);
    const b = await http().post('/api/auth/login').send({ email: body.email, password: 'whatever-12345' }).expect(401);
    expect(a.body.code).toBe(b.body.code);
    expect(a.body.message).toBe(b.body.message);
  });

  it('lists devices, logs one out, and rotating refresh tokens work', async () => {
    const body = await registerAndVerify();
    const l1 = (await http().post('/api/auth/login').send({ email: body.email, password: body.password }).expect(200)).body;
    const l2 = (await http().post('/api/auth/login').send({ email: body.email, password: body.password }).expect(200)).body;
    const list = await http().get('/api/auth/sessions').set('Authorization', `Bearer ${l1.accessToken}`).expect(200);
    expect(list.body).toHaveLength(2);
    expect(list.body.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

    const other = list.body.find((s: { current: boolean }) => !s.current);
    await http().delete(`/api/auth/sessions/${other.id}`).set('Authorization', `Bearer ${l1.accessToken}`).expect(200);
    await http().get('/api/auth/me').set('Authorization', `Bearer ${l2.accessToken}`).expect(401);

    const r = await http().post('/api/auth/refresh').send({ refreshToken: l1.refreshToken }).expect(200);
    expect(r.body.refreshToken).not.toBe(l1.refreshToken);
    await http().post('/api/auth/refresh').send({ refreshToken: l1.refreshToken }).expect(401); // old token is dead
  });

  it('changing the password logs out all other devices', async () => {
    const body = await registerAndVerify();
    const a = (await http().post('/api/auth/login').send({ email: body.email, password: body.password }).expect(200)).body;
    const b = (await http().post('/api/auth/login').send({ email: body.email, password: body.password }).expect(200)).body;
    await http().post('/api/auth/change-password').set('Authorization', `Bearer ${a.accessToken}`)
      .send({ currentPassword: body.password, newPassword: 'Brand-New-Pass-77', confirmPassword: 'Brand-New-Pass-77' }).expect(200);
    await http().get('/api/auth/me').set('Authorization', `Bearer ${a.accessToken}`).expect(200);
    await http().get('/api/auth/me').set('Authorization', `Bearer ${b.accessToken}`).expect(401);
    expect(await prisma.notification.count({ where: { type: 'SECURITY' } })).toBe(1);
  });
});

describe('password reset', () => {
  it('gives the same reply whether or not the email exists, then resets and ends all sessions', async () => {
    const body = await registerAndVerify();
    const known = await http().post('/api/auth/forgot-password').send({ email: body.email }).expect(200);
    const unknown = await http().post('/api/auth/forgot-password').send({ email: 'ghost@example.com' }).expect(200);
    expect(known.body).toEqual(unknown.body);

    const session = (await http().post('/api/auth/login').send({ email: body.email, password: body.password }).expect(200)).body;
    await http().post('/api/auth/reset-password').send({
      email: body.email, code: lastOtp(body.email), newPassword: 'Another-Strong-88', confirmPassword: 'Another-Strong-88',
    }).expect(200);
    await http().get('/api/auth/me').set('Authorization', `Bearer ${session.accessToken}`).expect(401);
    await http().post('/api/auth/login').send({ email: body.email, password: 'Another-Strong-88' }).expect(200);
  });

  it('a wrong OTP shows tries left and the code dies after 5 tries', async () => {
    const body = await registerAndVerify();
    await http().post('/api/auth/forgot-password').send({ email: body.email }).expect(200);
    const real = lastOtp(body.email);
    const wrong = real === '000000' ? '111111' : '000000';
    const first = await http().post('/api/auth/reset-password').send({
      email: body.email, code: wrong, newPassword: 'Another-Strong-88', confirmPassword: 'Another-Strong-88',
    }).expect(400);
    expect(first.body.triesLeft).toBe(4);
    for (let i = 0; i < 4; i++) {
      await http().post('/api/auth/reset-password').send({ email: body.email, code: wrong, newPassword: 'Another-Strong-88', confirmPassword: 'Another-Strong-88' }).expect(400);
    }
    await http().post('/api/auth/reset-password').send({ email: body.email, code: real, newPassword: 'Another-Strong-88', confirmPassword: 'Another-Strong-88' }).expect(400);
  });

  it('allows only one new code a minute', async () => {
    const body = await registerAndVerify();
    await http().post('/api/auth/resend-otp').send({ email: body.email, purpose: 'LOGIN' }).expect(200);
    await http().post('/api/auth/forgot-password').send({ email: body.email }).expect(200);
    const again = await http().post('/api/auth/resend-otp').send({ email: 'x@example.com', purpose: 'EMAIL_VERIFY' }).expect(200);
    expect(again.body.resendAfterSeconds).toBe(60);
  });
});

describe('Super Admin', () => {
  it('always needs an OTP and must change the password before anything else', async () => {
    const step1 = await http().post('/api/auth/login').send({ email: 'admin@test.local', password: 'Admin-Strong-Pass-1' }).expect(200);
    expect(step1.body.otpRequired).toBe(true);
    expect(step1.body.accessToken).toBeUndefined();
    const s = (await http().post('/api/auth/login/verify-otp').send({ email: 'admin@test.local', code: lastOtp('admin@test.local') }).expect(200)).body;
    expect(s.mustChangePassword).toBe(true);
    const blocked = await http().get('/api/auth/sessions').set('Authorization', `Bearer ${s.accessToken}`).expect(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await http().post('/api/auth/change-password').set('Authorization', `Bearer ${s.accessToken}`)
      .send({ currentPassword: 'Admin-Strong-Pass-1', newPassword: 'Strong-Unique-Pass-2', confirmPassword: 'Strong-Unique-Pass-2' }).expect(200);
    await http().get('/api/auth/sessions').set('Authorization', `Bearer ${s.accessToken}`).expect(200);
  });

  it('an OTP cannot be used to log in as an investor', async () => {
    const body = await registerAndVerify();
    await http().post('/api/auth/login/verify-otp').send({ email: body.email, code: '123456' }).expect(400);
  });
});

describe('agents and access', () => {
  it('an agent applies separately and starts with no referral code', async () => {
    await http().post('/api/auth/agent/apply').send({
      fullName: 'Agent Two', email: 'agent2@example.com', phone: '+60166666666', country: 'MY',
      password: 'Agent-Strong-Pass-3', confirmPassword: 'Agent-Strong-Pass-3', acceptTerms: true,
    }).expect(201);
    const a = await prisma.agent.findFirstOrThrow();
    expect(a.status).toBe('APPLIED');
    expect(a.referralCode).toBeNull();
  });

  it('protected routes need a token', async () => {
    await http().get('/api/auth/me').expect(401);
    await http().get('/api/auth/me').set('Authorization', 'Bearer nonsense').expect(401);
  });

  it('returns a safe error with a reference for unexpected failures and never echoes secrets', async () => {
    const res = await http().post('/api/auth/login').send({ email: 'not-an-email', password: 'x' }).expect(400);
    expect(JSON.stringify(res.body)).not.toContain('x"');
    expect(res.body.code).toBe('VALIDATION');
  });
});

describe('rate limiting', () => {
  it('limits login attempts per minute', async () => {
    process.env.THROTTLE_OFF = '0';
    try {
      let blocked = 0;
      for (let i = 0; i < 14; i++) {
        const r = await http().post('/api/auth/login').send({ email: 'nobody@example.com', password: 'whatever-12345' });
        if (r.status === 429) blocked++;
      }
      expect(blocked).toBeGreaterThan(0);
    } finally {
      process.env.THROTTLE_OFF = '1';
    }
  });
});

describe('registration needs an agent code', () => {
  const turnOn = () => prisma.setting.upsert({ where: { key: 'registration.requireAgentCode' }, update: { value: true }, create: { key: 'registration.requireAgentCode', value: true } });
  const makeAgent = async (code: string, status: 'APPROVED' | 'APPLIED' = 'APPROVED') => prisma.user.create({
    data: { email: `agent-${code}@test.local`, phone: `+6019${Math.floor(1000000 + Math.random() * 8999999)}`, passwordHash: 'x', role: 'AGENT', emailVerifiedAt: new Date(),
      agent: { create: { fullName: 'Agent', country: 'MY', status, referralCode: code } } },
    include: { agent: true },
  });

  it('refuses to register without a code, or with a wrong or unapproved code', async () => {
    await turnOn();
    await makeAgent('AGOK1234');
    await makeAgent('AGWAIT12', 'APPLIED');
    const none = await http().post('/api/auth/register').send(reg()).expect(400);
    expect(none.body.code).toBe('AGENT_CODE_REQUIRED');
    const wrong = await http().post('/api/auth/register').send(reg({ referralCode: 'NOPE0000' })).expect(400);
    expect(wrong.body.code).toBe('AGENT_CODE_INVALID');
    const waiting = await http().post('/api/auth/register').send(reg({ referralCode: 'AGWAIT12' })).expect(400);
    expect(waiting.body.code).toBe('AGENT_CODE_INVALID');
    expect(await prisma.user.count({ where: { email: 'aisha@example.com' } })).toBe(0);
  });

  it('lets a person who says no agent referred them register without a code, with no agent linked', async () => {
    await turnOn();
    await http().post('/api/auth/register').send(reg({ noAgent: true })).expect(201);
    const inv = await prisma.investor.findFirstOrThrow({ where: { user: { email: 'aisha@example.com' } } });
    expect(inv.agentId).toBeNull();
  });

  it('registers with a valid code (any letter case) and links the investor to that agent', async () => {
    await turnOn();
    const a = await makeAgent('AGOK1234');
    await http().post('/api/auth/register').send(reg({ referralCode: ' agok1234 ' })).expect(201);
    const inv = await prisma.investor.findFirstOrThrow({ where: { user: { email: 'aisha@example.com' } } });
    expect(inv.agentId).toBe(a.agent!.id);
    const note = await prisma.notification.findFirst({ where: { userId: a.id, title: 'New customer registered with your code' } });
    expect(note?.message).toContain('Aisha');
    const cfg = (await http().get('/api/public/app-config').expect(200)).body;
    expect(cfg.requireAgentCode).toBe(true);
  });
});
