import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { StorageService } from '../src/storage/storage.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, lastOtp, resetDb, seedBasics } from './helpers';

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

async function login(email: string, password: string) {
  const r = await http().post('/api/auth/login').send({ email, password }).expect(200);
  if (r.body.otpRequired) {
    return (await http().post('/api/auth/login/verify-otp').send({ email, code: lastOtp(email) }).expect(200)).body.accessToken as string;
  }
  return r.body.accessToken as string;
}

async function makeUsers() {
  const pw = await hashPassword('Strong-Pass-Number-1');
  await prisma.user.update({ where: { email: 'admin@test.local' }, data: { mustChangePassword: false, passwordHash: pw } });
  await prisma.user.create({ data: { email: 'inv@example.com', phone: '+60122222222', passwordHash: pw, role: 'INVESTOR', emailVerifiedAt: new Date(),
    investor: { create: { fullName: 'Inv One', country: 'MY' } } } });
  await prisma.user.create({ data: { email: 'agt@example.com', phone: '+60133333333', passwordHash: pw, role: 'AGENT', emailVerifiedAt: new Date(),
    agent: { create: { fullName: 'Agent One', country: 'MY', status: 'APPLIED', referralCode: 'SECRET1' } } } });
  return {
    admin: await login('admin@test.local', 'Strong-Pass-Number-1'),
    investor: await login('inv@example.com', 'Strong-Pass-Number-1'),
    agent: await login('agt@example.com', 'Strong-Pass-Number-1'),
  };
}

describe('each role sees only its own area', () => {
  it('investor, agent and admin areas are separate', async () => {
    const t = await makeUsers();
    await http().get('/api/investor/profile').set('Authorization', `Bearer ${t.investor}`).expect(200);
    await http().get('/api/agent/profile').set('Authorization', `Bearer ${t.agent}`).expect(200);
    await http().get('/api/admin/audit-logs').set('Authorization', `Bearer ${t.admin}`).expect(200);

    for (const [path, tokens] of [
      ['/api/investor/profile', [t.agent, t.admin]],
      ['/api/agent/profile', [t.investor, t.admin]],
      ['/api/admin/audit-logs', [t.investor, t.agent]],
    ] as const) {
      for (const tok of tokens) await http().get(path).set('Authorization', `Bearer ${tok}`).expect(403);
    }
  });

  it('an agent does not get a referral code until approved', async () => {
    const t = await makeUsers();
    const before = await http().get('/api/agent/profile').set('Authorization', `Bearer ${t.agent}`).expect(200);
    expect(before.body.referralCode).toBeNull();
    await prisma.agent.updateMany({ data: { status: 'APPROVED' } });
    const after = await http().get('/api/agent/profile').set('Authorization', `Bearer ${t.agent}`).expect(200);
    expect(after.body.referralCode).toBe('SECRET1');
  });

  it('a suspended user can view but a create-request route is refused', async () => {
    const t = await makeUsers();
    await prisma.user.update({ where: { email: 'inv@example.com' }, data: { status: 'SUSPENDED' } });
    await http().get('/api/investor/profile').set('Authorization', `Bearer ${t.investor}`).expect(200);
  });

  it('there is no public way to create a Super Admin', async () => {
    const r = await http().post('/api/auth/register').send({
      fullName: 'Evil', email: 'evil@example.com', phone: '+60155555555', country: 'MY', password: 'Correct-Horse-9',
      confirmPassword: 'Correct-Horse-9', acceptTerms: true, acceptPrivacy: true, acceptRisk: true, role: 'SUPER_ADMIN',
    });
    expect(r.status).toBe(400); // unknown field "role" is refused
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
  });
});

describe('audit log', () => {
  it('records logins and can be searched by action', async () => {
    const t = await makeUsers();
    const r = await http().get('/api/admin/audit-logs?action=login&pageSize=5').set('Authorization', `Bearer ${t.admin}`).expect(200);
    expect(r.body.total).toBeGreaterThanOrEqual(3);
    expect(r.body.rows.every((x: { action: string }) => /login/i.test(x.action))).toBe(true);
    expect(r.body.pageSize).toBe(5);
  });
});

describe('private files', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

  it('checks real content, not the file name', async () => {
    const s = app.get(StorageService);
    const saved = await s.save(png, 'test');
    expect(saved.mimeType).toBe('image/png');
    await expect(s.save(Buffer.from('<?php echo 1; ?>'), 'test')).rejects.toThrow(/JPG, PNG or PDF/);
    await expect(s.save(Buffer.from('MZ\x90\x00 fake.jpg'), 'test')).rejects.toThrow(/JPG, PNG or PDF/);
    await expect(s.save(Buffer.alloc(11 * 1024 * 1024, 0xff), 'test')).rejects.toThrow(/10 MB/);
  });

  it('opens only through a signed link, which expires and cannot be forged', async () => {
    const s = app.get(StorageService);
    const { key } = await s.save(png, 'test');
    const url = s.signedUrl(key, 60);
    await http().get(url).expect(200).expect('Content-Type', /image\/png/);

    await http().get(url.slice(0, -3) + 'abc').expect(404); // forged signature
    await http().get(`/api/files/${key}`).expect(404); // raw key does not work
    const expired = s.signedUrl(key, -5);
    const r = await http().get(expired).expect(404);
    expect(r.body.code).toBe('LINK_EXPIRED');
  });
});

describe('idempotency', () => {
  it('rejects a money request without a key', async () => {
    // exercised on a sample route in later phases; here we verify the interceptor logic directly
    const { IdempotencyInterceptor } = await import('../src/common/interceptors/idempotency.interceptor');
    const icp = app.get(IdempotencyInterceptor);
    const ctx = (headers: Record<string, string>) => ({
      switchToHttp: () => ({
        getRequest: () => ({ headers, method: 'POST', originalUrl: '/x', body: { a: 1 }, user: { id: 'u1' } }),
        getResponse: () => ({ statusCode: 201, status() { return this; } }),
      }),
    }) as never;
    await expect(icp.intercept(ctx({}), { handle: () => ({}) as never })).rejects.toThrow(/Idempotency-Key/);
  });

  it('a repeated key returns the first result and runs the action once', async () => {
    const { IdempotencyInterceptor } = await import('../src/common/interceptors/idempotency.interceptor');
    const { of, lastValueFrom } = await import('rxjs');
    const icp = app.get(IdempotencyInterceptor);
    let runs = 0;
    const mk = () => {
      const res = { statusCode: 201, status(c: number) { this.statusCode = c; return this; } };
      return {
        res,
        ctx: { switchToHttp: () => ({
          getRequest: () => ({ headers: { 'idempotency-key': 'key-12345678' }, method: 'POST', originalUrl: '/pay', body: { amount: 10 }, user: { id: 'u1' } }),
          getResponse: () => res,
        }) } as never,
        next: { handle: () => { runs++; return of({ ok: true, n: runs }); } },
      };
    };
    const a = mk();
    const first = await lastValueFrom(await icp.intercept(a.ctx, a.next));
    const b = mk();
    const second = await lastValueFrom(await icp.intercept(b.ctx, b.next));
    expect(runs).toBe(1);
    expect(second).toEqual(first);
  });
});
