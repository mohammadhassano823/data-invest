import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { fromSen, todayMY, toSen } from '@datainvest/shared';
import type { Role } from '../generated/prisma/enums';
import { AuditService } from '../common/services/audit.service';
import { ReferenceService } from '../common/services/reference.service';
import { rm } from '../common/money';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AllocateDto, CapitalDto, ProfitReceiptDto } from './returns.dto';

type Actor = { id: string; role: Role };
const OUT = { type: 'EXTERNAL' } as const;
const BANK = { type: 'INVESTOR_MONEY_BANK' } as const;
const POOL = { type: 'RETURN_POOL' } as const;
const CAPITAL = { type: 'CAPITAL_IN_BUSINESS' } as const;
const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Rule 8: investors are paid only from profit that was really received and recorded with proof.
 * Profit comes in as a receipt, is allocated to due returns, and only then can the return be paid.
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly refs: ReferenceService,
    private readonly audit: AuditService, private readonly notes: NotificationsService,
  ) {}

  // ───────── profit receipts ─────────
  async recordReceipt(dto: ProfitReceiptDto, a: Actor, ip?: string) {
    if (!dto.proofKey.startsWith('proofs/')) throw new BadRequestException({ code: 'PROOF_REQUIRED', field: 'proofKey', message: 'Please upload the proof (bank statement or receipt) first.' });
    if (new Date(dto.receivedOn) > new Date()) throw new BadRequestException({ code: 'VALIDATION', field: 'receivedOn', message: 'The date cannot be in the future.' });
    const amount = toSen(dto.amount);
    if (amount <= 0n) throw new UnprocessableEntityException({ code: 'INVALID_AMOUNT', message: 'Amount must be more than zero.' });
    return this.prisma.$transaction(async (tx) => {
      const reference = await this.refs.next('PRF', tx);
      const r = await tx.profitReceipt.create({ data: { reference, source: dto.source, description: dto.description, amount: fromSen(amount), receivedOn: new Date(dto.receivedOn), proofKey: dto.proofKey, recordedById: a.id } });
      await this.ledger.post({
        type: dto.source === 'OWNER_CONTRIBUTION' ? 'OWNER_CONTRIBUTION' : 'PROFIT_RECEIVED', idempotencyKey: `profit-receipt:${r.id}`,
        description: `Profit received ${reference}`, linkedType: 'PROFIT_RECEIPT', linkedId: r.id, createdById: a.id,
        moves: [{ from: OUT, to: BANK, amount }, { from: OUT, to: POOL, amount }],
      }, tx);
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'PROFIT_RECEIPT_RECORDED', recordType: 'ProfitReceipt', recordId: r.id, newValue: { amount: dto.amount, source: dto.source }, ipAddress: ip }, tx);
      return this.receiptView({ ...r, allocated: 0n });
    });
  }

  private receiptView(r: { id: string; reference: string; source: string; description: string; amount: { toString(): string }; receivedOn: Date; createdAt: Date; allocated: bigint }) {
    const total = toSen(r.amount.toString());
    return { id: r.id, reference: r.reference, source: r.source, description: r.description, amount: rm(r.amount), receivedOn: day(r.receivedOn), allocated: fromSen(r.allocated), remaining: fromSen(total - r.allocated), createdAt: r.createdAt };
  }

  async receipts() {
    const rows = await this.prisma.profitReceipt.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { allocations: { select: { amount: true } }, dividends: { select: { totalAmount: true } } } });
    return rows.map((r) => this.receiptView({ ...r, allocated: r.allocations.reduce((s, x) => s + toSen(x.amount.toString()), 0n) + r.dividends.reduce((s, x) => s + toSen(x.totalAmount.toString()), 0n) }));
  }

  // ───────── returns queue ─────────
  private async view(id: string) {
    const r = await this.prisma.returnSchedule.findUnique({ where: { id }, include: { allocations: true, investment: { include: { investor: { select: { fullName: true } }, planVersion: { select: { name: true } } } } } });
    if (!r) throw new NotFoundException();
    const allocated = r.allocations.reduce((s, x) => s + toSen(x.amount.toString()), 0n);
    return {
      id: r.id, number: r.number, dueDate: day(r.dueDate), status: r.status, holdReason: r.holdReason, profit: rm(r.profit), principal: rm(r.principal),
      allocated: fromSen(allocated), profitStillNeeded: fromSen(toSen(r.profit.toString()) - allocated),
      investmentId: r.investmentId, investmentReference: r.investment.reference, investorName: r.investment.investor.fullName, planName: r.investment.planVersion.name,
    };
  }

  async list(status?: string) {
    const rows = await this.prisma.returnSchedule.findMany({ where: status ? { status: status as never } : { status: { not: 'SCHEDULED' } }, orderBy: [{ dueDate: 'asc' }, { number: 'asc' }], take: 300, select: { id: true } });
    return Promise.all(rows.map((r) => this.view(r.id)));
  }

  get(id: string) { return this.view(id); }

  /** Link real profit to a due return. */
  async allocate(id: string, dto: AllocateDto, a: Actor, ip?: string) {
    const amount = toSen(dto.amount);
    if (amount <= 0n) throw new UnprocessableEntityException({ code: 'INVALID_AMOUNT', message: 'Amount must be more than zero.' });
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.returnSchedule.findUnique({ where: { id }, include: { allocations: true } });
      if (!r) throw new NotFoundException();
      if (r.status !== 'DUE' && r.status !== 'ON_HOLD') throw new ConflictException({ code: 'WRONG_STATE', message: 'Profit can be allocated only to a return that is due or on hold.' });
      const have = r.allocations.reduce((s, x) => s + toSen(x.amount.toString()), 0n);
      const need = toSen(r.profit.toString()) - have;
      if (amount > need) throw new UnprocessableEntityException({ code: 'OVER_ALLOCATION', message: `This return needs only RM ${fromSen(need)} more profit.` });
      const receipt = await tx.profitReceipt.findUnique({ where: { id: dto.receiptId }, include: { allocations: { select: { amount: true } }, dividends: { select: { totalAmount: true } } } });
      if (!receipt) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Profit receipt not found.' });
      const left = toSen(receipt.amount.toString()) - receipt.allocations.reduce((s, x) => s + toSen(x.amount.toString()), 0n) - receipt.dividends.reduce((s, x) => s + toSen(x.totalAmount.toString()), 0n);
      if (amount > left) throw new UnprocessableEntityException({ code: 'RECEIPT_TOO_SMALL', message: `This receipt has only RM ${fromSen(left)} left to allocate.` });
      await tx.profitAllocation.create({ data: { receiptId: receipt.id, returnId: id, amount: fromSen(amount), createdById: a.id } });
      if (have + amount === toSen(r.profit.toString())) {
        await tx.returnSchedule.update({ where: { id }, data: { status: 'REALIZED', holdReason: null } });
        await tx.statusHistory.create({ data: { entityType: 'RETURN', entityId: id, fromStatus: r.status, toStatus: 'REALIZED', actorId: a.id } });
      }
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'PROFIT_ALLOCATED', recordType: 'ReturnSchedule', recordId: id, newValue: { receiptId: receipt.id, amount: dto.amount }, ipAddress: ip }, tx);
    });
    return this.view(id);
  }

  async hold(id: string, reason: string | undefined, a: Actor, ip?: string) {
    if (!reason || reason.trim().length < 3) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please give a reason.' });
    const r = await this.prisma.returnSchedule.updateMany({ where: { id, status: 'DUE' }, data: { status: 'ON_HOLD', holdReason: reason } });
    if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only a due return can be put on hold.' });
    await this.prisma.statusHistory.create({ data: { entityType: 'RETURN', entityId: id, fromStatus: 'DUE', toStatus: 'ON_HOLD', actorId: a.id, reason } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'RETURN_ON_HOLD', recordType: 'ReturnSchedule', recordId: id, reason, ipAddress: ip });
    return this.view(id);
  }

  async approve(id: string, a: Actor, ip?: string) {
    const r = await this.prisma.returnSchedule.updateMany({ where: { id, status: 'REALIZED' }, data: { status: 'APPROVED', approvedById: a.id } });
    if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only a return with enough recorded profit can be approved.' });
    await this.prisma.statusHistory.create({ data: { entityType: 'RETURN', entityId: id, fromStatus: 'REALIZED', toStatus: 'APPROVED', actorId: a.id } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'RETURN_APPROVED', recordType: 'ReturnSchedule', recordId: id, ipAddress: ip });
    return this.view(id);
  }

  /** Approved -> Paid: profit leaves the return pool and the principal leaves "invested"; both arrive in the wallet. */
  async pay(id: string, a: Actor, ip?: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.returnSchedule.findUnique({ where: { id }, include: { investment: { include: { investor: true } } } });
      if (!r) throw new NotFoundException();
      if (r.status === 'PAID') return;
      const claim = await tx.returnSchedule.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'PAID', paidAt: new Date() } });
      if (claim.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only an approved return can be paid.' });
      const userId = r.investment.investor.userId;
      const profit = toSen(r.profit.toString());
      // A recorded loss reduces the principal that comes back. The lost part already left the invested balance.
      const lossRows = await tx.investmentLoss.findMany({ where: { investmentId: r.investmentId } });
      const lost = lossRows.reduce((sum, l) => sum + toSen(l.amount.toString()), 0n);
      const gross = toSen(r.principal.toString());
      const principal = gross > 0n ? (gross > lost ? gross - lost : 0n) : 0n;
      if (profit > 0n) {
        await this.ledger.post({ type: 'RETURN_PAID', idempotencyKey: `return-profit:${id}`, description: `Profit for ${r.investment.reference}`, linkedType: 'RETURN', linkedId: id, createdById: a.id,
          moves: [{ from: POOL, to: { type: 'INVESTOR_AVAILABLE', userId }, amount: profit }] }, tx);
      }
      if (principal > 0n) {
        await this.ledger.post({ type: 'PRINCIPAL_RETURNED', idempotencyKey: `return-principal:${id}`, description: `Principal of ${r.investment.reference}`, linkedType: 'RETURN', linkedId: id, createdById: a.id,
          moves: [{ from: { type: 'INVESTOR_INVESTED', userId }, to: { type: 'INVESTOR_AVAILABLE', userId }, amount: principal }] }, tx);
      }
      await tx.statusHistory.create({ data: { entityType: 'RETURN', entityId: id, fromStatus: 'APPROVED', toStatus: 'PAID', actorId: a.id } });
      const unpaid = await tx.returnSchedule.count({ where: { investmentId: r.investmentId, status: { not: 'PAID' } } });
      if (unpaid === 0) {
        const prev = r.investment.status;
        await tx.investment.update({ where: { id: r.investmentId }, data: { status: 'COMPLETED' } });
        await tx.statusHistory.create({ data: { entityType: 'INVESTMENT', entityId: r.investmentId, fromStatus: prev, toStatus: 'COMPLETED', actorId: a.id } });
      } else if (r.investment.status === 'MATURED') {
        await tx.investment.update({ where: { id: r.investmentId }, data: { status: 'RETURN_PROCESSING' } });
        await tx.statusHistory.create({ data: { entityType: 'INVESTMENT', entityId: r.investmentId, fromStatus: 'MATURED', toStatus: 'RETURN_PROCESSING', actorId: a.id } });
      }
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'RETURN_PAID', recordType: 'ReturnSchedule', recordId: id, newValue: { profit: fromSen(profit), principal: fromSen(principal) }, ipAddress: ip }, tx);
      await this.notes.notify({ userId, type: 'RETURN', title: 'Return paid', message: `RM ${fromSen(profit + principal)} from ${r.investment.reference} was added to your wallet.`, link: '/investor/wallet' }, tx);
    }, { timeout: 30_000, maxWait: 10_000 });
    return this.view(id);
  }

  // ───────── business capital ─────────
  /** Cash that belongs to investors can go to the business only up to the principal that is invested. */
  async moveCapital(direction: 'SENT_TO_BUSINESS' | 'RECEIVED_FROM_BUSINESS', dto: CapitalDto, a: Actor, ip?: string) {
    const amount = toSen(dto.amount);
    if (amount <= 0n) throw new UnprocessableEntityException({ code: 'INVALID_AMOUNT', message: 'Amount must be more than zero.' });
    if (new Date(dto.movedOn) > new Date()) throw new BadRequestException({ code: 'VALIDATION', field: 'movedOn', message: 'The date cannot be in the future.' });
    return this.prisma.$transaction(async (tx) => {
      if (direction === 'SENT_TO_BUSINESS') {
        const sums = await tx.$queryRaw<{ s: string | null }[]>`SELECT COALESCE(SUM(balance), 0)::text AS s FROM "LedgerAccount" WHERE type = 'INVESTOR_INVESTED'`;
        const invested = toSen(sums[0]?.s ?? '0');
        const inBusiness = await this.ledger.balance(CAPITAL);
        if (inBusiness + amount > invested) {
          throw new UnprocessableEntityException({ code: 'CAPITAL_LIMIT', message: `Only RM ${fromSen(invested - inBusiness)} more can be sent. The business cannot hold more than the invested principal.` });
        }
      }
      const reference = await this.refs.next('CAP', tx);
      const moves = direction === 'SENT_TO_BUSINESS' ? [{ from: BANK, to: CAPITAL, amount }] : [{ from: CAPITAL, to: BANK, amount }];
      const j = await this.ledger.post({
        type: direction === 'SENT_TO_BUSINESS' ? 'PRINCIPAL_SENT_TO_BUSINESS' : 'PRINCIPAL_RETURNED_FROM_BUSINESS', idempotencyKey: `capital:${reference}`,
        description: `${reference}: ${dto.purpose}`, linkedType: 'CAPITAL', createdById: a.id, moves,
      }, tx);
      const m = await tx.businessCapitalMovement.create({ data: { reference, direction, amount: fromSen(amount), purpose: dto.purpose, movedOn: new Date(dto.movedOn), proofKey: dto.proofKey ?? null, recordedById: a.id, journalId: j.id } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: direction === 'SENT_TO_BUSINESS' ? 'CAPITAL_SENT' : 'CAPITAL_RETURNED', recordType: 'BusinessCapitalMovement', recordId: m.id, newValue: { amount: dto.amount }, ipAddress: ip }, tx);
      return { id: m.id, reference, direction, amount: fromSen(amount) };
    });
  }

  async capitalSummary() {
    const sums = await this.prisma.$queryRaw<{ s: string | null }[]>`SELECT COALESCE(SUM(balance), 0)::text AS s FROM "LedgerAccount" WHERE type = 'INVESTOR_INVESTED'`;
    const [bank, capital, pool] = await Promise.all([this.ledger.balance(BANK), this.ledger.balance(CAPITAL), this.ledger.balance(POOL)]);
    const movements = await this.prisma.businessCapitalMovement.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
    return {
      investedPrincipal: fromSen(toSen(sums[0]?.s ?? '0')), investorMoneyBank: fromSen(bank), capitalInBusiness: fromSen(capital), returnPool: fromSen(pool),
      movements: movements.map((m) => ({ reference: m.reference, direction: m.direction, amount: rm(m.amount), purpose: m.purpose, movedOn: day(m.movedOn), createdAt: m.createdAt })),
    };
  }

  /** Marks zero-profit rows (principal only) as realized the moment they fall due. Called by the daily job. */
  async autoRealizeZeroProfit() {
    const rows = await this.prisma.returnSchedule.findMany({ where: { status: 'DUE', profit: 0 }, select: { id: true } });
    for (const r of rows) {
      await this.prisma.returnSchedule.updateMany({ where: { id: r.id, status: 'DUE' }, data: { status: 'REALIZED' } });
      await this.prisma.statusHistory.create({ data: { entityType: 'RETURN', entityId: r.id, fromStatus: 'DUE', toStatus: 'REALIZED', reason: 'No profit to allocate' } });
    }
    return rows.length;
  }

  today() { return todayMY(); }
}
