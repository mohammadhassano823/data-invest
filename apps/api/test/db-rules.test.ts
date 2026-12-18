import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDb } from './helpers';

const prisma = new PrismaService();
beforeAll(async () => prisma.$connect());
afterAll(async () => prisma.$disconnect());
beforeEach(async () => resetDb(prisma));

const acct = (type: 'INVESTOR_MONEY_BANK' | 'INVESTOR_AVAILABLE' | 'EXTERNAL', userId?: string) =>
  prisma.ledgerAccount.create({ data: { type, userId } });

async function journal(ref: string, lines: { accountId: string; direction: 'DEBIT' | 'CREDIT'; amount: string }[]) {
  return prisma.journalEntry.create({
    data: {
      reference: ref, type: 'DEPOSIT_APPROVED', idempotencyKey: ref,
      lines: { create: lines.map((l) => ({ ...l, balanceAfter: '0.00' })) },
    },
  });
}

describe('ledger rules', () => {
  it('accepts a balanced entry and refuses an unbalanced one', async () => {
    const a = await acct('INVESTOR_MONEY_BANK');
    const b = await acct('EXTERNAL');
    await journal('J1', [
      { accountId: a.id, direction: 'CREDIT', amount: '100.00' },
      { accountId: b.id, direction: 'DEBIT', amount: '100.00' },
    ]);
    await expect(
      journal('J2', [
        { accountId: a.id, direction: 'CREDIT', amount: '100.00' },
        { accountId: b.id, direction: 'DEBIT', amount: '99.99' },
      ]),
    ).rejects.toThrow(/not balanced/);
    expect(await prisma.journalEntry.count()).toBe(1); // the failed one left nothing behind
  });

  it('never lets an account go below zero (except the outside account)', async () => {
    const a = await acct('INVESTOR_MONEY_BANK');
    await expect(prisma.ledgerAccount.update({ where: { id: a.id }, data: { balance: '-0.01' } })).rejects.toThrow();
    const ext = await acct('EXTERNAL');
    await prisma.ledgerAccount.update({ where: { id: ext.id }, data: { balance: '-500.00' } });
  });

  it('is append-only: lines and entries can never be edited or deleted', async () => {
    const a = await acct('INVESTOR_MONEY_BANK');
    const b = await acct('EXTERNAL');
    const j = await journal('J3', [
      { accountId: a.id, direction: 'CREDIT', amount: '10.00' },
      { accountId: b.id, direction: 'DEBIT', amount: '10.00' },
    ]);
    const line = await prisma.ledgerLine.findFirstOrThrow({ where: { journalId: j.id } });
    await expect(prisma.ledgerLine.update({ where: { id: line.id }, data: { amount: '99.00' } })).rejects.toThrow(/append-only/);
    await expect(prisma.ledgerLine.delete({ where: { id: line.id } })).rejects.toThrow(/append-only/);
    await expect(prisma.journalEntry.update({ where: { id: j.id }, data: { description: 'x' } })).rejects.toThrow(/append-only/);
    await expect(prisma.journalEntry.delete({ where: { id: j.id } })).rejects.toThrow(/append-only/);
  });

  it('the same request cannot be posted twice', async () => {
    const a = await acct('INVESTOR_MONEY_BANK');
    const b = await acct('EXTERNAL');
    const lines = [
      { accountId: a.id, direction: 'CREDIT' as const, amount: '10.00' },
      { accountId: b.id, direction: 'DEBIT' as const, amount: '10.00' },
    ];
    await journal('J4', lines);
    await expect(prisma.journalEntry.create({ data: { reference: 'J4b', type: 'DEPOSIT_APPROVED', idempotencyKey: 'J4' } })).rejects.toThrow();
  });
});

describe('audit log', () => {
  it('can be written but never edited or cleared', async () => {
    const row = await prisma.auditLog.create({ data: { action: 'TEST' } });
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { action: 'X' } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.deleteMany()).rejects.toThrow(/append-only/);
  });
});

async function makePlanAndInvestment() {
  const user = await prisma.user.create({
    data: { email: 'i@x.com', phone: '+60100000001', passwordHash: 'x', role: 'INVESTOR', investor: { create: { fullName: 'I', country: 'MY' } } },
    include: { investor: true },
  });
  const plan = await prisma.plan.create({ data: { code: 'P1' } });
  const version = await prisma.planVersion.create({
    data: {
      planId: plan.id, version: 1, name: 'Plan', description: 'd', minAmount: '100', maxAmount: '100', amountFixed: true,
      profitMethod: 'PERCENT_FULL_TERM', roiPercent: '80', durationValue: 28, durationUnit: 'DAYS', startRule: 'ON_APPROVAL',
      payoutTiming: 'AT_MATURITY', totalCapacity: '100000', perInvestorLimit: '1000', planTerms: 't', riskDisclosure: 'r', createdById: user.id,
    },
  });
  const inv = await prisma.investment.create({
    data: {
      reference: 'INV-1', investorId: user.investor!.id, planVersionId: version.id, amount: '100', projectedProfit: '80',
      fundingSource: 'WALLET', acceptedTerms: { roi: '80' },
    },
  });
  return { plan, version, inv };
}

describe('locked terms', () => {
  it('a published plan version is locked, a draft is not', async () => {
    const { version } = await makePlanAndInvestment();
    await prisma.planVersion.update({ where: { id: version.id }, data: { name: 'Edited draft' } });
    await prisma.planVersion.update({ where: { id: version.id }, data: { publishedAt: new Date() } });
    await expect(prisma.planVersion.update({ where: { id: version.id }, data: { roiPercent: '90' } })).rejects.toThrow(/locked/);
    await expect(prisma.planVersion.delete({ where: { id: version.id } })).rejects.toThrow();
  });

  it('accepted investment terms and amounts cannot be edited, but status can move', async () => {
    const { inv } = await makePlanAndInvestment();
    await expect(prisma.investment.update({ where: { id: inv.id }, data: { acceptedTerms: { roi: '999' } } })).rejects.toThrow(/cannot be edited/);
    await expect(prisma.investment.update({ where: { id: inv.id }, data: { amount: '5000' } })).rejects.toThrow(/cannot be edited/);
    await expect(prisma.investment.delete({ where: { id: inv.id } })).rejects.toThrow();
    const ok = await prisma.investment.update({ where: { id: inv.id }, data: { status: 'UNDER_REVIEW' } });
    expect(ok.status).toBe('UNDER_REVIEW');
  });

  it('return amounts and dates are fixed, status can change', async () => {
    const { inv } = await makePlanAndInvestment();
    const r = await prisma.returnSchedule.create({
      data: { investmentId: inv.id, number: 1, dueDate: new Date('2027-01-12'), profit: '80', principal: '100' },
    });
    await expect(prisma.returnSchedule.update({ where: { id: r.id }, data: { profit: '999' } })).rejects.toThrow(/cannot be edited/);
    await prisma.returnSchedule.update({ where: { id: r.id }, data: { status: 'DUE' } });
  });
});

describe('profit can only pay returns up to what was received', () => {
  it('refuses to allocate more than the receipt, in total', async () => {
    const { inv } = await makePlanAndInvestment();
    const r1 = await prisma.returnSchedule.create({ data: { investmentId: inv.id, number: 1, dueDate: new Date('2027-01-12'), profit: '80', principal: '0' } });
    const r2 = await prisma.returnSchedule.create({ data: { investmentId: inv.id, number: 2, dueDate: new Date('2027-01-13'), profit: '80', principal: '0' } });
    const receipt = await prisma.profitReceipt.create({
      data: { reference: 'PRF-1', description: 'rent', amount: '100.00', receivedOn: new Date(), proofKey: 'k', recordedById: 'a' },
    });
    await prisma.profitAllocation.create({ data: { receiptId: receipt.id, returnId: r1.id, amount: '60.00', createdById: 'a' } });
    await expect(
      prisma.profitAllocation.create({ data: { receiptId: receipt.id, returnId: r2.id, amount: '40.01', createdById: 'a' } }),
    ).rejects.toThrow(/exceeds/);
    await prisma.profitAllocation.create({ data: { receiptId: receipt.id, returnId: r2.id, amount: '40.00', createdById: 'a' } });
    await expect(prisma.profitReceipt.update({ where: { id: receipt.id }, data: { amount: '9999' } })).rejects.toThrow(/append-only/);
  });
});
