import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { fromSen, toSen } from '@datainvest/shared';
import { Prisma } from '../generated/prisma/client';
import type { Role } from '../generated/prisma/enums';
import { rm } from '../common/money';
import { AccessService } from '../common/services/access.service';
import { AuditService } from '../common/services/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReferenceService } from '../common/services/reference.service';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import type { CreateDepositDto, PaymentMethodDto, SubmitReceiptDto } from './wallet.dto';

type Actor = { id: string; role: Role };
const OUT = { type: 'EXTERNAL' } as const;
const BANK = { type: 'INVESTOR_MONEY_BANK' } as const;
const money = rm;

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly access: AccessService,
    private readonly refs: ReferenceService, private readonly audit: AuditService, private readonly notes: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  // ───────── wallet ─────────
  async summary(userId: string) {
    const [available, reserved, invested] = await Promise.all([
      this.ledger.balance({ type: 'INVESTOR_AVAILABLE', userId }),
      this.ledger.balance({ type: 'INVESTOR_RESERVED', userId }),
      this.ledger.balance({ type: 'INVESTOR_INVESTED', userId }),
    ]);
    return {
      available: fromSen(available), reserved: fromSen(reserved), invested: fromSen(invested),
      withdrawable: fromSen(available), total: fromSen(available + reserved + invested),
    };
  }

  /** Every change to the investor's wallet, newest first. */
  async history(userId: string, page = 1, f: { type?: string; from?: string; to?: string } = {}) {
    const take = 20;
    const acct = await this.prisma.ledgerAccount.findFirst({ where: { type: 'INVESTOR_AVAILABLE', userId } });
    if (!acct) return { items: [], page, hasMore: false };
    const lines = await this.prisma.ledgerLine.findMany({
      where: { accountId: acct.id, journal: f.type ? { type: f.type as never } : undefined, createdAt: { gte: f.from ? new Date(f.from) : undefined, lt: f.to ? new Date(new Date(f.to).getTime() + 86_400_000) : undefined } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * take, take: take + 1, include: { journal: true },
    });
    return {
      page, hasMore: lines.length > take,
      items: lines.slice(0, take).map((l) => ({
        date: l.createdAt, type: l.journal.type, description: l.journal.description, reference: l.journal.reference,
        linkedType: l.journal.linkedType, linkedId: l.journal.linkedId,
        direction: l.direction === 'CREDIT' ? 'IN' : 'OUT', amount: money(l.amount), balanceAfter: money(l.balanceAfter),
      })),
    };
  }

  /** The whole filtered history as CSV, for the Download history button. */
  async historyCsv(userId: string, f: { type?: string; from?: string; to?: string } = {}) {
    const esc = (v: unknown) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const rows: string[] = ['Date,Reference,Type,Money in,Money out,Balance after'];
    for (let page = 1; page <= 50; page++) {
      const h = await this.history(userId, page, f);
      for (const t of h.items) rows.push([t.date.toISOString(), t.reference, t.type, t.direction === 'IN' ? t.amount : '', t.direction === 'OUT' ? t.amount : '', t.balanceAfter].map(esc).join(','));
      if (!h.hasMore) break;
    }
    return rows.join('\n');
  }

  // ───────── payment methods ─────────
  async enabledMethods() {
    const rows = await this.prisma.paymentMethod.findMany({ where: { enabled: true }, orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }] });
    return rows.map((m) => ({ id: m.id, name: m.name, bankName: m.bankName, accountName: m.accountName, accountNumber: m.accountNumber, instructions: m.instructions, minAmount: money(m.minAmount), maxAmount: money(m.maxAmount) }));
  }

  async adminMethods() { return this.prisma.paymentMethod.findMany({ orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }] }); }

  private checkMethod(dto: PaymentMethodDto) {
    if (toSen(dto.minAmount) <= 0n || toSen(dto.maxAmount) < toSen(dto.minAmount)) {
      throw new BadRequestException({ code: 'VALIDATION', field: 'maxAmount', message: 'Maximum must be at least the minimum, and the minimum above zero.' });
    }
  }

  async createMethod(dto: PaymentMethodDto, a: Actor, ip?: string) {
    this.checkMethod(dto);
    const m = await this.prisma.paymentMethod.create({ data: dto });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'PAYMENT_METHOD_CREATED', recordType: 'PaymentMethod', recordId: m.id, newValue: { name: dto.name, enabled: dto.enabled }, ipAddress: ip });
    return m;
  }

  async updateMethod(id: string, dto: PaymentMethodDto, a: Actor, ip?: string) {
    this.checkMethod(dto);
    const old = await this.prisma.paymentMethod.findUnique({ where: { id } });
    if (!old) throw new NotFoundException();
    const m = await this.prisma.paymentMethod.update({ where: { id }, data: dto });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'PAYMENT_METHOD_UPDATED', recordType: 'PaymentMethod', recordId: id, oldValue: { enabled: old.enabled, bankName: old.bankName }, newValue: { enabled: dto.enabled, bankName: dto.bankName }, ipAddress: ip });
    return m;
  }

  // ───────── deposits (investor) ─────────
  private view(d: Prisma.DepositGetPayload<{ include: { method: true } }>) {
    return {
      id: d.id, reference: d.reference, amount: money(d.amount), status: d.status,
      method: { name: d.method.name, bankName: d.method.bankName, accountName: d.method.accountName, accountNumber: d.method.accountNumber, instructions: d.method.instructions },
      transferNote: `Use this reference in your bank transfer: ${d.reference}`,
      bankReference: d.bankReference, transferDate: d.transferDate ? d.transferDate.toISOString().slice(0, 10) : null,
      receiptUrl: d.receiptKey ? this.storage.signedUrl(d.receiptKey) : null,
      decisionNote: d.status === 'REJECTED' ? d.decisionNote : null, createdAt: d.createdAt, decidedAt: d.decidedAt,
    };
  }

  async createDeposit(userId: string, dto: CreateDepositDto) {
    const investor = await this.access.investorForMoney(userId);
    const method = await this.prisma.paymentMethod.findFirst({ where: { id: dto.methodId, enabled: true } });
    if (!method) throw new NotFoundException({ code: 'NOT_FOUND', message: 'This payment method is not available.' });
    const amount = toSen(dto.amount);
    if (amount < toSen(money(method.minAmount)) || amount > toSen(money(method.maxAmount))) {
      throw new UnprocessableEntityException({ code: 'AMOUNT_OUT_OF_RANGE', message: `Enter an amount between RM ${money(method.minAmount)} and RM ${money(method.maxAmount)}.` });
    }
    const d = await this.prisma.$transaction(async (tx) => {
      const reference = await this.refs.next('DEP', tx);
      const created = await tx.deposit.create({ data: { reference, investorId: investor.id, methodId: method.id, amount: fromSen(amount) }, include: { method: true } });
      await tx.statusHistory.create({ data: { entityType: 'DEPOSIT', entityId: created.id, toStatus: 'PENDING', actorId: userId } });
      return created;
    });
    return this.view(d);
  }

  async myDeposits(userId: string) {
    const inv = await this.access.investorOf(userId);
    const rows = await this.prisma.deposit.findMany({ where: { investorId: inv.id }, orderBy: { createdAt: 'desc' }, include: { method: true } });
    return rows.map((d) => this.view(d));
  }

  /** Someone else's deposit looks like it does not exist (section 3). */
  private async mine(userId: string, id: string) {
    const inv = await this.access.investorOf(userId);
    const d = await this.prisma.deposit.findFirst({ where: { id, investorId: inv.id }, include: { method: true } });
    if (!d) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found.' });
    return d;
  }

  async myDeposit(userId: string, id: string) { return this.view(await this.mine(userId, id)); }

  async submitReceipt(userId: string, id: string, dto: SubmitReceiptDto) {
    const d = await this.mine(userId, id);
    if (!dto.receiptKey.startsWith(`receipts/${userId}/`)) {
      throw new BadRequestException({ code: 'RECEIPT_INVALID', message: 'Please upload the receipt again.' });
    }
    if (new Date(dto.transferDate) > new Date()) throw new BadRequestException({ code: 'VALIDATION', field: 'transferDate', message: 'The transfer date cannot be in the future.' });
    const r = await this.prisma.deposit.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'UNDER_REVIEW', bankReference: dto.bankReference, transferDate: new Date(dto.transferDate), receiptKey: dto.receiptKey },
    });
    if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This deposit can no longer be changed.' });
    await this.prisma.statusHistory.create({ data: { entityType: 'DEPOSIT', entityId: id, fromStatus: 'PENDING', toStatus: 'UNDER_REVIEW', actorId: userId } });
    void d;
    return this.myDeposit(userId, id);
  }

  async cancelDeposit(userId: string, id: string) {
    await this.mine(userId, id);
    const r = await this.prisma.deposit.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
    if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only a deposit that is still pending can be cancelled.' });
    await this.prisma.statusHistory.create({ data: { entityType: 'DEPOSIT', entityId: id, fromStatus: 'PENDING', toStatus: 'CANCELLED', actorId: userId } });
    return this.myDeposit(userId, id);
  }

  // ───────── deposits (admin) ─────────
  async adminList(status?: string) {
    const rows = await this.prisma.deposit.findMany({
      where: status ? { status: status as never } : undefined, orderBy: { createdAt: 'desc' }, take: 200,
      include: { method: true, investor: { select: { fullName: true, kycStatus: true } } },
    });
    const refs = rows.map((r) => r.bankReference).filter((x): x is string => !!x);
    const dupes = refs.length ? await this.prisma.deposit.groupBy({ by: ['bankReference'], where: { bankReference: { in: refs } }, _count: { _all: true } }) : [];
    const dup = new Set(dupes.filter((x) => x._count._all > 1).map((x) => x.bankReference));
    return rows.map((d) => ({ ...this.view(d), investorName: d.investor.fullName, kycStatus: d.investor.kycStatus, repeatedBankReference: !!d.bankReference && dup.has(d.bankReference) }));
  }

  async adminGet(id: string) {
    const d = await this.prisma.deposit.findUnique({ where: { id }, include: { method: true, investor: { select: { fullName: true, kycStatus: true } } } });
    if (!d) throw new NotFoundException();
    const history = await this.prisma.statusHistory.findMany({ where: { entityType: 'DEPOSIT', entityId: id }, orderBy: { createdAt: 'asc' } });
    const wallet = await this.summary((await this.prisma.investor.findUniqueOrThrow({ where: { id: d.investorId } })).userId);
    return { ...this.view(d), investorName: d.investor.fullName, kycStatus: d.investor.kycStatus, wallet, history };
  }

  /** Two admins (or two tabs) approving the same deposit give only one credit. */
  async approve(id: string, a: Actor, note: string | undefined, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.deposit.findUnique({ where: { id }, include: { investor: true } });
      if (!d) throw new NotFoundException();
      if (d.status === 'APPROVED') return { ok: true, alreadyApproved: true };
      const r = await tx.deposit.updateMany({ where: { id, status: 'UNDER_REVIEW' }, data: { status: 'APPROVED', reviewerId: a.id, decisionNote: note ?? null, decidedAt: new Date() } });
      if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only a deposit that is under review can be approved.' });
      const amount = toSen(money(d.amount));
      await this.ledger.post({
        type: 'DEPOSIT_APPROVED', idempotencyKey: `deposit:${id}`, description: `Deposit ${d.reference}`,
        linkedType: 'DEPOSIT', linkedId: id, createdById: a.id,
        moves: [{ from: OUT, to: BANK, amount }, { from: OUT, to: { type: 'INVESTOR_AVAILABLE', userId: d.investor.userId }, amount }],
      }, tx);
      await tx.statusHistory.create({ data: { entityType: 'DEPOSIT', entityId: id, fromStatus: 'UNDER_REVIEW', toStatus: 'APPROVED', actorId: a.id, reason: note } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'DEPOSIT_APPROVED', recordType: 'Deposit', recordId: id, newValue: { amount: money(d.amount) }, reason: note, ipAddress: ip }, tx);
      await this.notes.notify({ userId: d.investor.userId, type: 'DEPOSIT', title: 'Deposit approved', message: `Your deposit ${d.reference} of RM ${money(d.amount)} was added to your wallet.`, link: '/investor/wallet' }, tx);
      return { ok: true, alreadyApproved: false };
    });
  }

  async reject(id: string, a: Actor, note: string | undefined, ip?: string) {
    if (!note || note.trim().length < 3) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'note', message: 'Please give a reason. The investor will see it.' });
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.deposit.findUnique({ where: { id }, include: { investor: true } });
      if (!d) throw new NotFoundException();
      const r = await tx.deposit.updateMany({ where: { id, status: 'UNDER_REVIEW' }, data: { status: 'REJECTED', reviewerId: a.id, decisionNote: note, decidedAt: new Date() } });
      if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only a deposit that is under review can be rejected.' });
      await tx.statusHistory.create({ data: { entityType: 'DEPOSIT', entityId: id, fromStatus: 'UNDER_REVIEW', toStatus: 'REJECTED', actorId: a.id, reason: note } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'DEPOSIT_REJECTED', recordType: 'Deposit', recordId: id, reason: note, ipAddress: ip }, tx);
      await this.notes.notify({ userId: d.investor.userId, type: 'DEPOSIT', title: 'Deposit rejected', message: `Your deposit ${d.reference} was not approved: ${note}`, link: '/investor/deposits' }, tx);
      return { ok: true };
    });
  }
}
