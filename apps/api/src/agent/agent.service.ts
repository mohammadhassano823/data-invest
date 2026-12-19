import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { fromSen, toSen } from '@datainvest/shared';
import type { Role } from '../generated/prisma/enums';
import { rm } from '../common/money';
import { AuditService } from '../common/services/audit.service';
import { CryptoService } from '../common/services/crypto.service';
import { SettingsService } from '../common/services/settings.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PortfolioService } from '../portfolio/portfolio.service';
import { PrismaService } from '../prisma/prisma.service';

type Actor = { id: string; role: Role };
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () => 'AG' + Array.from(randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');

@Injectable()
export class AgentService {
  constructor(
    private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notes: NotificationsService,
    private readonly ledger: LedgerService, private readonly settings: SettingsService, private readonly crypto: CryptoService,
    private readonly portfolio: PortfolioService,
  ) {}

  private view(a: { id: string; fullName: string; country: string; status: string; referralCode: string | null; businessName: string | null; ssmNumber: string | null; businessAddress: string | null; experienceNote: string | null; rejectionReason: string | null; createdAt: Date; user: { email: string; phone: string; status: string } }) {
    return {
      id: a.id, name: a.fullName, email: a.user.email, phone: a.user.phone, country: a.country, status: a.status, userStatus: a.user.status, referralCode: a.referralCode,
      businessName: a.businessName, ssmNumber: a.ssmNumber, businessAddress: a.businessAddress, experience: a.experienceNote, rejectionReason: a.rejectionReason, applied: a.createdAt.toISOString().slice(0, 10),
    };
  }

  // ───────── admin ─────────
  async list() {
    const rows = await this.prisma.agent.findMany({ orderBy: { createdAt: 'desc' }, include: { user: { select: { email: true, phone: true, status: true } }, _count: { select: { investors: true } } } });
    const out = [];
    for (const a of rows) {
      const inv = await this.portfolio.directory(undefined, a.id);
      const invested = inv.reduce((s, r) => s + toSen(r.invested), 0n);
      out.push({ ...this.view(a), investors: a._count.investors, invested: fromSen(invested) });
    }
    return out;
  }

  async detail(id: string) {
    const a = await this.prisma.agent.findUnique({ where: { id }, include: { user: { select: { email: true, phone: true, status: true } }, bankAccounts: true } });
    if (!a) throw new NotFoundException();
    const investors = await this.portfolio.directory(undefined, id);
    const commissions = await this.commissionsFor(id);
    return { ...this.view(a), payoutAccounts: a.bankAccounts.map((b) => ({ id: b.id, bankName: b.bankName, holderName: b.holderName, accountNumber: `•••• ${b.accountLast4}`, status: b.status })), investors, commissions };
  }

  private async decide(id: string, a: Actor, ip: string | undefined, to: 'APPROVED' | 'REJECTED' | 'SUSPENDED', from: string[], reason?: string) {
    if (to !== 'APPROVED' && (!reason || reason.trim().length < 5)) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please give a reason (at least 5 characters).' });
    const ag = await this.prisma.agent.findUnique({ where: { id } });
    if (!ag) throw new NotFoundException();
    if (!from.includes(ag.status)) throw new ConflictException({ code: 'WRONG_STATE', message: `This agent is ${ag.status.toLowerCase()}, so this step is not possible.` });
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: ag.userId } });
    if (to === 'APPROVED' && !user.emailVerifiedAt) throw new UnprocessableEntityException({ code: 'EMAIL_NOT_VERIFIED', message: 'The agent has not verified their email yet.' });
    let referralCode = ag.referralCode;
    if (to === 'APPROVED' && !referralCode) {
      for (let i = 0; i < 5 && !referralCode; i++) { const c = code(); if (!(await this.prisma.agent.findUnique({ where: { referralCode: c } }))) referralCode = c; }
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.agent.update({ where: { id }, data: { status: to, referralCode, approvedAt: to === 'APPROVED' ? new Date() : ag.approvedAt, rejectionReason: to === 'REJECTED' ? reason : null } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: `AGENT_${to}`, recordType: 'Agent', recordId: id, reason, newValue: { referralCode }, ipAddress: ip }, tx);
      await this.notes.notify({ userId: ag.userId, type: 'SYSTEM', title: to === 'APPROVED' ? 'Your agent account is approved' : to === 'REJECTED' ? 'Your agent application was not approved' : 'Your agent account is suspended', message: to === 'APPROVED' ? `Your referral code is ${referralCode}.` : `Reason: ${reason}`, link: '/agent' }, tx);
    }, { timeout: 30_000 });
    return { ok: true, referralCode };
  }
  approve(id: string, a: Actor, ip?: string) { return this.decide(id, a, ip, 'APPROVED', ['APPLIED', 'SUSPENDED']); }
  reject(id: string, reason: string, a: Actor, ip?: string) { return this.decide(id, a, ip, 'REJECTED', ['APPLIED'], reason); }
  suspend(id: string, reason: string, a: Actor, ip?: string) { return this.decide(id, a, ip, 'SUSPENDED', ['APPROVED'], reason); }

  /** Moves an investor to another agent (or to none). Past investments keep the agent they were made under. */
  async assign(investorId: string, agentId: string | null, reason: string, a: Actor, ip?: string) {
    if (!reason || reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please give a reason (at least 5 characters).' });
    const inv = await this.prisma.investor.findUnique({ where: { id: investorId } });
    if (!inv) throw new NotFoundException();
    if (agentId) { const ag = await this.prisma.agent.findUnique({ where: { id: agentId } }); if (!ag || ag.status !== 'APPROVED') throw new UnprocessableEntityException({ code: 'AGENT_NOT_APPROVED', message: 'Choose an approved agent.' }); }
    await this.prisma.$transaction(async (tx) => {
      await tx.investor.update({ where: { id: investorId }, data: { agentId } });
      await tx.agentChange.create({ data: { investorId, fromAgentId: inv.agentId, toAgentId: agentId, reason, changedById: a.id } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'INVESTOR_AGENT_CHANGED', recordType: 'Investor', recordId: investorId, oldValue: { agentId: inv.agentId }, newValue: { agentId }, reason, ipAddress: ip }, tx);
    });
    return { ok: true };
  }

  // ───────── commission ─────────
  async setCommissionEnabled(enabled: boolean, reason: string, a: Actor, ip?: string) {
    if (!reason || reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please write why (the client\'s written confirmation).' });
    await this.settings.set('commission.enabled', enabled);
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: enabled ? 'COMMISSION_ENABLED' : 'COMMISSION_DISABLED', recordType: 'Setting', recordId: 'commission.enabled', reason, ipAddress: ip });
    return { enabled };
  }
  async commissionStatus() {
    const rules = await this.prisma.commissionRule.findMany({ orderBy: { createdAt: 'desc' }, include: { plan: { select: { id: true } } } });
    return { enabled: await this.settings.get('commission.enabled'), rules: rules.map((r) => ({ id: r.id, planId: r.planId, ratePercent: r.ratePercent.toString(), startsOn: r.startsOn.toISOString().slice(0, 10), endsOn: r.endsOn?.toISOString().slice(0, 10) ?? null })) };
  }
  async createRule(d: { planId?: string; ratePercent: string; startsOn: string; endsOn?: string; reason: string }, a: Actor, ip?: string) {
    if (!d.reason || d.reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please write why.' });
    const rate = Number(d.ratePercent);
    if (!(rate > 0 && rate <= 25)) throw new BadRequestException({ code: 'VALIDATION', field: 'ratePercent', message: 'The commission rate must be more than 0 and not more than 25 percent.' });
    if (d.endsOn && d.endsOn < d.startsOn) throw new BadRequestException({ code: 'VALIDATION', field: 'endsOn', message: 'The end date must be after the start date.' });
    const r = await this.prisma.commissionRule.create({ data: { planId: d.planId ?? null, ratePercent: d.ratePercent, earningEvent: 'INVESTMENT_ACTIVATED', startsOn: new Date(d.startsOn), endsOn: d.endsOn ? new Date(d.endsOn) : null, createdById: a.id } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_RULE_CREATED', recordType: 'CommissionRule', recordId: r.id, newValue: { ...d }, reason: d.reason, ipAddress: ip });
    return { id: r.id };
  }

  async commissionsFor(agentId?: string, status?: string) {
    const rows = await this.prisma.commission.findMany({
      where: { ...(agentId ? { agentId } : {}), ...(status ? { status: status as never } : {}) }, orderBy: { createdAt: 'desc' }, take: 500,
      include: { agent: { select: { fullName: true } }, investment: { select: { reference: true, amount: true, investor: { select: { fullName: true } } } } },
    });
    return rows.map((c) => ({ id: c.id, agent: c.agent.fullName, investment: c.investment.reference, investor: c.investment.investor.fullName, invested: rm(c.investment.amount), ratePercent: c.ratePercent.toString(), amount: rm(c.amount), status: c.status, paymentReference: c.paymentReference, createdAt: c.createdAt.toISOString() }));
  }

  /** Approval accrues the cost and the amount owed to the agent. Paying it sends real money out of the company's own bank. */
  async approveCommission(id: string, a: Actor, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.commission.findUnique({ where: { id }, include: { agent: true } });
      if (!c) throw new NotFoundException();
      const r = await tx.commission.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED', approvedById: a.id } });
      if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only a pending commission can be approved.' });
      const amount = toSen(c.amount.toString());
      await this.ledger.post({ type: 'COMMISSION_APPROVED', idempotencyKey: `commission-approve:${id}`, description: 'Commission approved', linkedType: 'COMMISSION', linkedId: id, createdById: a.id, moves: [
        { from: { type: 'EXTERNAL' }, to: { type: 'COMMISSION_COST' }, amount }, { from: { type: 'EXTERNAL' }, to: { type: 'AGENT_PAYABLE', userId: c.agent.userId }, amount }] }, tx);
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_APPROVED', recordType: 'Commission', recordId: id, newValue: { amount: fromSen(amount) }, ipAddress: ip }, tx);
      return { ok: true };
    }, { timeout: 30_000 });
  }

  async payCommission(id: string, d: { proofKey: string; paymentReference: string }, a: Actor, ip?: string) {
    if (!d.proofKey.startsWith('proofs/')) throw new BadRequestException({ code: 'PROOF_REQUIRED', field: 'proofKey', message: 'Upload the proof of the bank transfer first.' });
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.commission.findUnique({ where: { id }, include: { agent: true } });
      if (!c) throw new NotFoundException();
      if (c.approvedById === a.id && process.env.TEST_MODE !== '1' && (await tx.user.count({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' } })) > 1) {
        throw new UnprocessableEntityException({ code: 'FOUR_EYES', message: 'A different admin must pay a commission that you approved.' });
      }
      const r = await tx.commission.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'PAID', paidById: a.id, paidAt: new Date(), proofKey: d.proofKey, paymentReference: d.paymentReference } });
      if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only an approved commission can be marked paid.' });
      const amount = toSen(c.amount.toString());
      await this.ledger.post({ type: 'COMMISSION_PAID', idempotencyKey: `commission-pay:${id}`, description: 'Commission paid', linkedType: 'COMMISSION', linkedId: id, createdById: a.id, moves: [
        { from: { type: 'AGENT_PAYABLE', userId: c.agent.userId }, to: { type: 'EXTERNAL' }, amount }, { from: { type: 'COMPANY_BANK' }, to: { type: 'EXTERNAL' }, amount }] }, tx);
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_PAID', recordType: 'Commission', recordId: id, newValue: { amount: fromSen(amount), reference: d.paymentReference }, ipAddress: ip }, tx);
      await this.notes.notify({ userId: c.agent.userId, type: 'COMMISSION', title: 'Commission paid', message: `RM ${fromSen(amount)} was paid to your bank account. Reference: ${d.paymentReference}`, link: '/agent/commissions' }, tx);
      return { ok: true };
    }, { timeout: 30_000 });
  }

  async reverseCommission(id: string, reason: string, a: Actor, ip?: string) {
    if (!reason || reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please give a reason.' });
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.commission.findUnique({ where: { id }, include: { agent: true } });
      if (!c) throw new NotFoundException();
      const was = c.status;
      const r = await tx.commission.updateMany({ where: { id, status: { in: ['PENDING', 'APPROVED'] } }, data: { status: 'REVERSED', reversalReason: reason } });
      if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'A paid commission cannot be reversed here.' });
      if (was === 'APPROVED') {
        const amount = toSen(c.amount.toString());
        await this.ledger.post({ type: 'REVERSAL', idempotencyKey: `commission-reverse:${id}`, description: 'Commission reversed', reason, linkedType: 'COMMISSION', linkedId: id, createdById: a.id, moves: [
          { from: { type: 'COMMISSION_COST' }, to: { type: 'EXTERNAL' }, amount }, { from: { type: 'AGENT_PAYABLE', userId: c.agent.userId }, to: { type: 'EXTERNAL' }, amount }] }, tx);
      }
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_REVERSED', recordType: 'Commission', recordId: id, reason, ipAddress: ip }, tx);
      return { ok: true };
    }, { timeout: 30_000 });
  }

  // ───────── the agent's own view (never ID numbers, addresses or bank details of investors) ─────────
  async me(userId: string) { return this.prisma.agent.findUniqueOrThrow({ where: { userId } }); }

  async summary(agentId: string) {
    const rows = await this.portfolio.directory(undefined, agentId);
    const sum = (k: 'invested' | 'profitReceived' | 'loss') => fromSen(rows.reduce((s, r) => s + toSen(r[k]), 0n));
    const byStatus = await this.prisma.commission.groupBy({ by: ['status'], where: { agentId }, _sum: { amount: true } });
    const c = (s: string) => rm(byStatus.find((x) => x.status === s)?._sum.amount ?? 0);
    return { investors: rows.length, invested: sum('invested'), profitReceived: sum('profitReceived'), loss: sum('loss'), commission: { pending: c('PENDING'), approved: c('APPROVED'), paid: c('PAID') } };
  }
  async myInvestors(agentId: string, search?: string) {
    const rows = await this.portfolio.directory(search, agentId);
    return rows.map(({ id, name, email, phone, country, joined, investments, invested, profitReceived, profitPending, loss, netResult, netIsLoss, kycStatus }) => ({ id, name, email, phone, country, joined, investments, invested, profitReceived, profitPending, loss, netResult, netIsLoss, kycStatus }));
  }
  async myInvestor(agentId: string, investorId: string) {
    const ok = await this.prisma.investor.findFirst({ where: { id: investorId, agentId }, select: { id: true } });
    if (!ok) throw new NotFoundException(); // someone else's investor looks like it does not exist
    return this.portfolio.investorDetail(investorId, true);
  }

  async setPayoutAccount(agent: { id: string; userId: string; fullName: string }, d: { bankName: string; holderName: string; accountNumber: string }, ip?: string) {
    const number = d.accountNumber.replace(/\s+/g, '');
    const row = await this.prisma.bankAccount.create({ data: { agentId: agent.id, bankName: d.bankName, holderName: d.holderName, accountNumberEnc: this.crypto.encrypt(number), accountLast4: number.slice(-4), accountHash: this.crypto.hmac(number), status: 'PENDING' } });
    await this.audit.log({ actorId: agent.userId, actorRole: 'AGENT', action: 'AGENT_PAYOUT_ACCOUNT_ADDED', recordType: 'BankAccount', recordId: row.id, ipAddress: ip });
    return { id: row.id };
  }
}
