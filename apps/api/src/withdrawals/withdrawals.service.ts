import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { fromSen, toSen, todayMY } from '@datainvest/shared';
import type { Role } from '../generated/prisma/enums';
import { rm } from '../common/money';
import { AccessService } from '../common/services/access.service';
import { AuditService } from '../common/services/audit.service';
import { CryptoService } from '../common/services/crypto.service';
import { OtpService } from '../common/services/otp.service';
import { ReferenceService } from '../common/services/reference.service';
import { SettingsService } from '../common/services/settings.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import type { AddBankAccountDto, CreateWithdrawalDto, MarkPaidDto } from './withdrawals.dto';

type Actor = { id: string; role: Role };
const OPEN = ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] as const;
const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

@Injectable()
export class WithdrawalsService {
  constructor(
    private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly access: AccessService,
    private readonly otp: OtpService, private readonly crypto: CryptoService, private readonly refs: ReferenceService,
    private readonly settings: SettingsService, private readonly audit: AuditService, private readonly notes: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  private async me(userId: string) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { investor: true } });
  }

  // ───────── bank accounts ─────────
  async sendBankOtp(userId: string) {
    await this.access.investorForMoney(userId);
    const u = await this.me(userId);
    return this.otp.issue({ purpose: 'BANK_ACCOUNT', email: u.email, userId });
  }

  private bankView(b: { id: string; bankName: string; holderName: string; accountLast4: string; status: string; decisionNote: string | null }) {
    return { id: b.id, bankName: b.bankName, holderName: b.holderName, accountNumber: `•••• ${b.accountLast4}`, status: b.status, note: b.decisionNote };
  }

  async addBank(userId: string, dto: AddBankAccountDto) {
    const investor = await this.access.investorForMoney(userId);
    const u = await this.me(userId);
    // The money may only go to an account in the investor's own name (section 4).
    const kyc = await this.prisma.kycSubmission.findFirst({ where: { investorId: investor.id, status: 'APPROVED' }, orderBy: { attempt: 'desc' } });
    if (!kyc || norm(kyc.legalName) !== norm(dto.holderName)) {
      throw new UnprocessableEntityException({ code: 'HOLDER_NAME_MISMATCH', field: 'holderName', message: 'The account holder name must match the name on your verified identity.' });
    }
    await this.otp.verify({ purpose: 'BANK_ACCOUNT', email: u.email, code: dto.code });
    const number = dto.accountNumber.replace(/[ -]/g, '');
    const hash = this.crypto.hmac(`${dto.bankName}:${number}`);
    const clash = await this.prisma.bankAccount.findFirst({ where: { accountHash: hash, investorId: { not: investor.id }, status: { not: 'DISABLED' } } });
    if (clash) throw new ConflictException({ code: 'BANK_IN_USE', message: 'This bank account is already registered to another person.' });
    const mine = await this.prisma.bankAccount.findFirst({ where: { accountHash: hash, investorId: investor.id, status: { not: 'DISABLED' } } });
    if (mine) throw new ConflictException({ code: 'BANK_EXISTS', message: 'You already added this account.' });
    const b = await this.prisma.bankAccount.create({
      data: { investorId: investor.id, bankName: dto.bankName, holderName: dto.holderName, accountNumberEnc: this.crypto.encrypt(number), accountLast4: number.slice(-4), accountHash: hash },
    });
    return this.bankView(b);
  }

  async myBanks(userId: string) {
    const inv = await this.access.investorOf(userId);
    const rows = await this.prisma.bankAccount.findMany({ where: { investorId: inv.id, status: { not: 'DISABLED' } }, orderBy: { createdAt: 'desc' } });
    return rows.map((b) => this.bankView(b));
  }

  async removeBank(userId: string, id: string) {
    const inv = await this.access.investorOf(userId);
    const b = await this.prisma.bankAccount.findFirst({ where: { id, investorId: inv.id, status: { not: 'DISABLED' } } });
    if (!b) throw new NotFoundException();
    const open = await this.prisma.withdrawal.count({ where: { bankAccountId: id, status: { in: [...OPEN] } } });
    if (open > 0) throw new ConflictException({ code: 'PENDING_WITHDRAWAL', message: 'You have a withdrawal in progress to this account. You can remove it after it is finished.' });
    await this.prisma.bankAccount.update({ where: { id }, data: { status: 'DISABLED' } });
    return { ok: true };
  }

  async adminBanks(status?: string) {
    const rows = await this.prisma.bankAccount.findMany({
      where: { investorId: { not: null }, status: (status ?? 'PENDING') as never }, orderBy: { createdAt: 'asc' }, take: 200, include: { investor: { select: { fullName: true } } },
    });
    const out = [];
    for (const b of rows) {
      const [kyc, dup] = await Promise.all([
        this.prisma.kycSubmission.findFirst({ where: { investorId: b.investorId!, status: 'APPROVED' }, orderBy: { attempt: 'desc' }, select: { legalName: true } }),
        this.prisma.bankAccount.count({ where: { accountHash: b.accountHash, investorId: { not: b.investorId }, status: { not: 'REJECTED' } } }),
      ]);
      const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
      out.push({ ...this.bankView(b), investorName: b.investor?.fullName, createdAt: b.createdAt, kycName: kyc?.legalName ?? null, nameMatchesKyc: kyc ? norm(kyc.legalName) === norm(b.holderName) : null, usedByOthers: dup });
    }
    return out;
  }

  async decideBank(id: string, to: 'VERIFIED' | 'REJECTED', note: string | undefined, a: Actor, ip?: string) {
    if (to === 'REJECTED' && (!note || note.trim().length < 3)) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'note', message: 'Please give a reason. The investor will see it.' });
    return this.prisma.$transaction(async (tx) => {
      const b = await tx.bankAccount.findUnique({ where: { id }, include: { investor: true } });
      if (!b || !b.investor) throw new NotFoundException();
      const r = await tx.bankAccount.updateMany({ where: { id, status: 'PENDING' }, data: { status: to, decisionNote: note ?? null, verifiedById: a.id } });
      if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This bank account was already decided.' });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: `BANK_${to}`, recordType: 'BankAccount', recordId: id, reason: note, ipAddress: ip }, tx);
      await this.notes.notify({ userId: b.investor.userId, type: 'SECURITY', title: to === 'VERIFIED' ? 'Bank account verified' : 'Bank account not accepted', message: to === 'VERIFIED' ? `Your account ending ${b.accountLast4} can now be used for withdrawals.` : `Your account ending ${b.accountLast4} was not accepted: ${note}`, link: '/investor/bank-accounts' }, tx);
      return { ok: true };
    });
  }

  // ───────── withdrawals ─────────
  async rules() {
    const [min, max, fee, text] = await Promise.all([
      this.settings.get('money.withdrawalMin'), this.settings.get('money.withdrawalMax'), this.settings.get('money.withdrawalFee'), this.settings.get('money.withdrawalProcessingText'),
    ]);
    return { min: rm(min), max: rm(max), fee: rm(fee), processing: text };
  }

  async sendWithdrawalOtp(userId: string) {
    await this.access.investorForMoney(userId);
    const u = await this.me(userId);
    return this.otp.issue({ purpose: 'WITHDRAWAL', email: u.email, userId });
  }

  private view(w: { id: string; reference: string; amount: unknown; fee: unknown; netAmount: unknown; status: string; paymentReference: string | null; paymentDate: Date | null; decisionNote: string | null; createdAt: Date; bankAccount?: { bankName: string; accountLast4: string } }) {
    return {
      id: w.id, reference: w.reference, amount: rm(w.amount as never), fee: rm(w.fee as never), netAmount: rm(w.netAmount as never), status: w.status,
      paymentReference: w.paymentReference, paymentDate: w.paymentDate ? w.paymentDate.toISOString().slice(0, 10) : null, note: w.decisionNote, createdAt: w.createdAt,
      bank: w.bankAccount ? `${w.bankAccount.bankName} •••• ${w.bankAccount.accountLast4}` : undefined,
    };
  }

  async create(userId: string, dto: CreateWithdrawalDto) {
    const investor = await this.access.investorForMoney(userId);
    const u = await this.me(userId);
    await this.otp.verify({ purpose: 'WITHDRAWAL', email: u.email, code: dto.code });
    const bank = await this.prisma.bankAccount.findFirst({ where: { id: dto.bankAccountId, investorId: investor.id } });
    if (!bank) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Bank account not found.' });
    if (bank.status !== 'VERIFIED') throw new UnprocessableEntityException({ code: 'BANK_NOT_VERIFIED', message: 'This bank account is not verified yet.' });
    const r = await this.rules();
    const amount = toSen(dto.amount);
    const fee = toSen(r.fee);
    if (amount <= 0n || amount <= fee) throw new UnprocessableEntityException({ code: 'AMOUNT_OUT_OF_RANGE', message: 'The amount must be more than the withdrawal fee.' });
    if (amount < toSen(r.min) || (toSen(r.max) > 0n && amount > toSen(r.max))) {
      throw new UnprocessableEntityException({ code: 'AMOUNT_OUT_OF_RANGE', message: toSen(r.max) > 0n ? `Enter an amount between RM ${r.min} and RM ${r.max}.` : `The smallest withdrawal is RM ${r.min}.` });
    }
    return this.prisma.$transaction(async (tx) => {
      const reference = await this.refs.next('WDR', tx);
      const w = await tx.withdrawal.create({
        data: { reference, investorId: investor.id, bankAccountId: bank.id, amount: fromSen(amount), fee: fromSen(fee), netAmount: fromSen(amount - fee) },
        include: { bankAccount: true },
      });
      // The money is set aside at once so it cannot be spent twice.
      await this.ledger.post({
        type: 'RESERVE', idempotencyKey: `wd-reserve:${w.id}`, description: `Withdrawal ${reference}`, linkedType: 'WITHDRAWAL', linkedId: w.id, createdById: userId,
        moves: [{ from: { type: 'INVESTOR_AVAILABLE', userId }, to: { type: 'INVESTOR_RESERVED', userId }, amount }],
      }, tx);
      await tx.statusHistory.create({ data: { entityType: 'WITHDRAWAL', entityId: w.id, toStatus: 'PENDING', actorId: userId } });
      return this.view(w);
    });
  }

  async mine(userId: string) {
    const inv = await this.access.investorOf(userId);
    const rows = await this.prisma.withdrawal.findMany({ where: { investorId: inv.id }, orderBy: { createdAt: 'desc' }, take: 100, include: { bankAccount: true } });
    return rows.map((w) => this.view(w));
  }

  async cancel(userId: string, id: string) {
    const inv = await this.access.investorOf(userId);
    const w = await this.prisma.withdrawal.findFirst({ where: { id, investorId: inv.id } });
    if (!w) throw new NotFoundException();
    return this.release(id, 'CANCELLED', 'Cancelled by investor', { id: userId, role: 'INVESTOR' }, ['PENDING']);
  }

  /** Puts the reserved money back in the wallet. Used for cancel, reject and a failed transfer. */
  private async release(id: string, to: 'CANCELLED' | 'REJECTED' | 'FAILED', note: string, a: Actor, from: string[], ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const w = await tx.withdrawal.findUnique({ where: { id }, include: { investor: true } });
      if (!w) throw new NotFoundException();
      const c = await tx.withdrawal.updateMany({ where: { id, status: { in: from as never } }, data: { status: to, decisionNote: note, reviewerId: a.role === 'INVESTOR' ? undefined : a.id } });
      if (c.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This withdrawal cannot be changed any more.' });
      await this.ledger.post({
        type: 'RELEASE', idempotencyKey: `wd-release:${id}`, description: `Withdrawal ${w.reference} ${to.toLowerCase()}`, linkedType: 'WITHDRAWAL', linkedId: id, createdById: a.id,
        moves: [{ from: { type: 'INVESTOR_RESERVED', userId: w.investor.userId }, to: { type: 'INVESTOR_AVAILABLE', userId: w.investor.userId }, amount: toSen(rm(w.amount)) }],
      }, tx);
      await tx.statusHistory.create({ data: { entityType: 'WITHDRAWAL', entityId: id, fromStatus: w.status, toStatus: to, actorId: a.id, reason: note } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: `WITHDRAWAL_${to}`, recordType: 'Withdrawal', recordId: id, reason: note, ipAddress: ip }, tx);
      if (a.role !== 'INVESTOR') {
        await this.notes.notify({ userId: w.investor.userId, type: 'WITHDRAWAL', title: 'Withdrawal not completed', message: `Your withdrawal ${w.reference} was not completed: ${note}. The money is back in your wallet.`, link: '/investor/withdrawals' }, tx);
      }
      return { ok: true };
    });
  }

  // ───────── admin ─────────
  async adminList(status?: string) {
    const rows = await this.prisma.withdrawal.findMany({
      where: status ? { status: status as never } : { status: { in: [...OPEN] } }, orderBy: { createdAt: 'asc' }, take: 200,
      include: { bankAccount: true, investor: { select: { fullName: true } } },
    });
    return rows.map((w) => ({ ...this.view(w), investorName: w.investor.fullName }));
  }

  async adminGet(id: string) {
    const w = await this.prisma.withdrawal.findUnique({ where: { id }, include: { bankAccount: true, investor: true } });
    if (!w) throw new NotFoundException();
    // Only the Super Admin who pays needs the full number, and only for this one record.
    const number = this.crypto.decrypt(w.bankAccount.accountNumberEnc);
    const history = await this.prisma.statusHistory.findMany({ where: { entityType: 'WITHDRAWAL', entityId: id }, orderBy: { createdAt: 'asc' } });
    const review = await this.reviewInfo(w.investorId, w.investor.userId, w.bankAccount, id);
    return { ...this.view(w), investorName: w.investor.fullName, payTo: { bankName: w.bankAccount.bankName, holderName: w.bankAccount.holderName, accountNumber: number }, history, review };
  }

  /** What the admin needs next to the request: money, identity, bank account and recent behaviour. Never shows another person's personal data. */
  private async reviewInfo(investorId: string, userId: string, bank: { id: string; holderName: string; status: string; accountHash: string }, thisId?: string) {
    const [available, reserved, kyc, recent, sameAccount, depositsTotal] = await Promise.all([
      this.ledger.balance({ type: 'INVESTOR_AVAILABLE', userId }), this.ledger.balance({ type: 'INVESTOR_RESERVED', userId }),
      this.prisma.kycSubmission.findFirst({ where: { investorId, status: 'APPROVED' }, orderBy: { attempt: 'desc' }, select: { legalName: true, decidedAt: true } }),
      this.prisma.withdrawal.findMany({ where: { investorId, ...(thisId ? { id: { not: thisId } } : {}) }, orderBy: { createdAt: 'desc' }, take: 5, select: { reference: true, amount: true, status: true, createdAt: true } }),
      this.prisma.bankAccount.count({ where: { accountHash: bank.accountHash, investorId: { not: investorId }, status: { not: 'REJECTED' } } }),
      this.prisma.deposit.aggregate({ where: { investorId, status: 'APPROVED' }, _sum: { amount: true } }),
    ]);
    const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
    return {
      availableBalance: fromSen(available), reservedBalance: fromSen(reserved),
      kycApproved: !!kyc, kycName: kyc?.legalName ?? null, nameMatchesBank: kyc ? norm(kyc.legalName) === norm(bank.holderName) : null,
      bankStatus: bank.status, bankUsedByOtherInvestors: sameAccount, totalDeposited: String(depositsTotal._sum.amount ?? '0.00'),
      recent: recent.map((r) => ({ reference: r.reference, amount: String(r.amount), status: r.status, createdAt: r.createdAt })),
    };
  }

  private async step(id: string, from: string[], to: 'UNDER_REVIEW' | 'APPROVED' | 'PROCESSING', a: Actor, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const w = await tx.withdrawal.findUnique({ where: { id } });
      if (!w) throw new NotFoundException();
      const c = await tx.withdrawal.updateMany({ where: { id, status: { in: from as never } }, data: { status: to, reviewerId: a.id, ...(to === 'APPROVED' ? { approvedById: a.id } : {}) } });
      if (c.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: `A withdrawal that is ${w.status.toLowerCase().replace('_', ' ')} cannot move to ${to.toLowerCase().replace('_', ' ')}.` });
      await tx.statusHistory.create({ data: { entityType: 'WITHDRAWAL', entityId: id, fromStatus: w.status, toStatus: to, actorId: a.id } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: `WITHDRAWAL_${to}`, recordType: 'Withdrawal', recordId: id, ipAddress: ip }, tx);
      return { ok: true };
    });
  }
  approve(id: string, a: Actor, ip?: string) { return this.step(id, ['PENDING', 'UNDER_REVIEW'], 'APPROVED', a, ip); }
  startProcessing(id: string, a: Actor, ip?: string) { return this.step(id, ['APPROVED'], 'PROCESSING', a, ip); }

  async reject(id: string, note: string | undefined, a: Actor, ip?: string) {
    if (!note || note.trim().length < 3) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'note', message: 'Please give a reason. The investor will see it.' });
    return this.release(id, 'REJECTED', note, a, ['PENDING', 'UNDER_REVIEW', 'APPROVED'], ip);
  }
  async fail(id: string, note: string | undefined, a: Actor, ip?: string) {
    if (!note || note.trim().length < 3) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'note', message: 'Please give a reason. The investor will see it.' });
    return this.release(id, 'FAILED', note, a, ['PROCESSING', 'APPROVED'], ip);
  }

  async uploadProof(buffer: Buffer) {
    return { key: (await this.storage.save(buffer, 'proofs')).key };
  }

  /** Marks paid only with the bank reference, the date and proof. The money leaves the books here. */
  async markPaid(id: string, dto: MarkPaidDto, a: Actor, ip?: string) {
    if (!dto.proofKey.startsWith('proofs/')) throw new BadRequestException({ code: 'PROOF_REQUIRED', field: 'proofKey', message: 'Upload the proof of the bank transfer first.' });
    if (dto.paymentDate > todayMY()) throw new BadRequestException({ code: 'VALIDATION', field: 'paymentDate', message: 'The payment date cannot be in the future.' });
    return this.prisma.$transaction(async (tx) => {
      const w = await tx.withdrawal.findUnique({ where: { id }, include: { investor: true } });
      if (!w) throw new NotFoundException();
      if (w.status === 'PAID') return { ok: true, alreadyPaid: true };
      const c = await tx.withdrawal.updateMany({ where: { id, status: { in: ['APPROVED', 'PROCESSING'] } }, data: { status: 'PAID', paymentReference: dto.paymentReference, paymentDate: new Date(dto.paymentDate), proofKey: dto.proofKey, reviewerId: a.id } });
      if (c.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Approve the withdrawal before marking it paid.' });
      const amount = toSen(rm(w.amount));
      const fee = toSen(rm(w.fee));
      const net = amount - fee;
      const uid = w.investor.userId;
      const moves = [
        { from: { type: 'INVESTOR_RESERVED' as const, userId: uid }, to: { type: 'EXTERNAL' as const }, amount: net },
        { from: { type: 'INVESTOR_MONEY_BANK' as const }, to: { type: 'EXTERNAL' as const }, amount: net },
        ...(fee > 0n ? [
          { from: { type: 'INVESTOR_RESERVED' as const, userId: uid }, to: { type: 'FEE_INCOME' as const }, amount: fee },
          { from: { type: 'INVESTOR_MONEY_BANK' as const }, to: { type: 'COMPANY_BANK' as const }, amount: fee },
        ] : []),
      ];
      await this.ledger.post({ type: 'WITHDRAWAL_PAID', idempotencyKey: `wd-paid:${id}`, description: `Withdrawal ${w.reference}`, linkedType: 'WITHDRAWAL', linkedId: id, createdById: a.id, moves }, tx);
      await tx.statusHistory.create({ data: { entityType: 'WITHDRAWAL', entityId: id, fromStatus: w.status, toStatus: 'PAID', actorId: a.id, reason: dto.paymentReference } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'WITHDRAWAL_PAID', recordType: 'Withdrawal', recordId: id, newValue: { net: fromSen(net), reference: dto.paymentReference }, ipAddress: ip }, tx);
      await this.notes.notify({ userId: uid, type: 'WITHDRAWAL', title: 'Withdrawal paid', message: `RM ${fromSen(net)} was sent to your bank account. Bank reference: ${dto.paymentReference}.`, link: '/investor/withdrawals' }, tx);
      return { ok: true, alreadyPaid: false };
    });
  }
}
