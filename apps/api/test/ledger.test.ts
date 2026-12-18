import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { toSen } from '@datainvest/shared';
import { LedgerService } from '../src/ledger/ledger.service';
import { ReferenceService } from '../src/common/services/reference.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDb } from './helpers';

const prisma = new PrismaService();
const ledger = new LedgerService(prisma, new ReferenceService(prisma));
let userId: string;

beforeAll(async () => prisma.$connect());
afterAll(async () => prisma.$disconnect());
beforeEach(async () => {
  await resetDb(prisma);
  const u = await prisma.user.create({ data: { email: 'a@test.local', phone: '+60100000001', passwordHash: 'x', role: 'INVESTOR' } });
  userId = u.id;
});

const OUT = { type: 'EXTERNAL' } as const;
const BANK = { type: 'INVESTOR_MONEY_BANK' } as const;
const avail = () => ({ type: 'INVESTOR_AVAILABLE', userId }) as const;
const reserved = () => ({ type: 'INVESTOR_RESERVED', userId }) as const;

const deposit = (key: string, rm: string) =>
  ledger.post({
    type: 'DEPOSIT_APPROVED', idempotencyKey: key,
    moves: [{ from: OUT, to: BANK, amount: toSen(rm) }, { from: OUT, to: avail(), amount: toSen(rm) }],
  });

describe('ledger service', () => {
  it('a deposit raises the bank and the investor balance together', async () => {
    await deposit('d1', '100.00');
    expect(await ledger.balance(BANK)).toBe(10000n);
    expect(await ledger.balance(avail())).toBe(10000n);
  });

  it('refuses to spend more than the balance and leaves nothing behind', async () => {
    await deposit('d1', '100.00');
    await expect(
      ledger.post({ type: 'RESERVE', idempotencyKey: 'r1', moves: [{ from: avail(), to: reserved(), amount: toSen('100.01') }] }),
    ).rejects.toThrow(/not enough/);
    expect(await ledger.balance(avail())).toBe(10000n);
    expect(await prisma.journalEntry.count({ where: { idempotencyKey: 'r1' } })).toBe(0);
  });

  it('the same request posts only once', async () => {
    const a = await deposit('same', '50.00');
    const b = await deposit('same', '50.00');
    expect(b.id).toBe(a.id);
    expect(await ledger.balance(avail())).toBe(5000n);
  });

  it('two requests on the same balance: only the first one that fits succeeds', async () => {
    await deposit('d1', '100.00');
    const attempt = (k: string) =>
      ledger.post({ type: 'RESERVE', idempotencyKey: k, moves: [{ from: avail(), to: reserved(), amount: toSen('80.00') }] });
    const results = await Promise.allSettled([attempt('p1'), attempt('p2')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await ledger.balance(avail())).toBe(2000n);
    expect(await ledger.balance(reserved())).toBe(8000n);
  });

  it('every account balance equals the sum of its lines', async () => {
    await deposit('d1', '100.00');
    await ledger.post({ type: 'RESERVE', idempotencyKey: 'r1', moves: [{ from: avail(), to: reserved(), amount: toSen('30.00') }] });
    const accounts = await prisma.ledgerAccount.findMany({ include: { lines: true } });
    for (const a of accounts) {
      const sum = a.lines.reduce((s, l) => s + (l.direction === 'CREDIT' ? 1n : -1n) * toSen(l.amount.toString()), 0n);
      expect(sum).toBe(toSen(a.balance.toString()));
    }
  });

  it('a reversal restores the balances, needs to fit, and works only once', async () => {
    const dep = await deposit('d1', '100.00');
    const rsv = await ledger.post({ type: 'RESERVE', idempotencyKey: 'r1', moves: [{ from: avail(), to: reserved(), amount: toSen('60.00') }] });
    await ledger.reverse(rsv.id, 'Posted by mistake', 'admin-1');
    expect(await ledger.balance(avail())).toBe(10000n);
    expect(await ledger.balance(reserved())).toBe(0n);
    await expect(ledger.reverse(rsv.id, 'again', 'admin-1')).rejects.toThrow(/already reversed/);
    // Reversing the deposit is fine now (money is still there)...
    await ledger.reverse(dep.id, 'Wrong deposit', 'admin-1');
    expect(await ledger.balance(BANK)).toBe(0n);
  });

  it('a reversal that would take money below zero is refused', async () => {
    const dep = await deposit('d1', '100.00');
    await ledger.post({ type: 'RESERVE', idempotencyKey: 'r1', moves: [{ from: avail(), to: reserved(), amount: toSen('60.00') }] });
    await expect(ledger.reverse(dep.id, 'Wrong deposit', 'admin-1')).rejects.toThrow(/not enough/);
    expect(await ledger.balance(BANK)).toBe(10000n);
  });
});
