import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { fromSen, toSen, todayMY } from '@datainvest/shared';
import type { Role } from '../generated/prisma/enums';
import { rm } from '../common/money';
import { AuditService } from '../common/services/audit.service';
import { CryptoService } from '../common/services/crypto.service';
import { SettingsService } from '../common/services/settings.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PortfolioService } from '../portfolio/portfolio.service';
import { CommissionService } from './commission.service';
import { PrismaService } from '../prisma/prisma.service';

type Actor = { id: string; role: Role };
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () => 'AG' + Array.from(randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');

@Injectable()
export class AgentService {
  constructor(
    private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notes: NotificationsService,
    private readonly ledger: LedgerService, private readonly settings: SettingsService, private readonly crypto: CryptoService,
    private readonly portfolio: PortfolioService, private readonly commission: CommissionService,
  ) {}

  private view(a: { id: string; fullName: string; country: string; status: string; referralCode: string | null; businessName: string | null; ssmNumber: string | null; businessAddress: string | null; experienceNote: string | null; rejectionReason: string | null; createdAt: Date; user: { email: string; phone: string; status: string } }) {
    return {
      id: a.id, name: a.fullName, email: a.user.email, phone: a.user.phone, country: a.country, status: a.status, userStatus: a.user.status, referralCode: a.referralCode,
      businessName: a.businessName, ssmNumber: a.ssmNumber, businessAddress: a.businessAddress, experience: a.experienceNote, rejectionReason: a.rejectionReason, applied: a.createdAt.toISOString().slice(0, 10),
    };
  }

  // ───────── admin ─────────
  async list() {
    const rows = await this.prisma.agent.findMany({ orderBy: { createdAt: 'desc' }, include: { user: { select: { email: true, phone: true, status: true } }, recruitedBy: { select: { id: true, fullName: true } }, _count: { select: { investors: true, recruits: true } } } });
    const out = [];
    for (const a of rows) {
      const inv = await this.portfolio.directory(undefined, a.id);
      const invested = inv.reduce((s, r) => s + toSen(r.invested), 0n);
      out.push({ ...this.view(a), recruitedBy: a.recruitedBy ? { id: a.recruitedBy.id, name: a.recruitedBy.fullName } : null, recruits: a._count.recruits, investors: a._count.investors, invested: fromSen(invested) });
    }
    return out;
  }

  async detail(id: string) {
    const a = await this.prisma.agent.findUnique({ where: { id }, include: { user: { select: { email: true, phone: true, status: true } }, bankAccounts: true, recruitedBy: { select: { id: true, fullName: true } } } });
    if (!a) throw new NotFoundException();
    const investors = await this.portfolio.directory(undefined, id);
    const commissions = await this.commissionsFor(id);
    return { ...this.view(a), recruitedBy: a.recruitedBy ? { id: a.recruitedBy.id, name: a.recruitedBy.fullName } : null, payoutAccounts: a.bankAccounts.map((b) => ({ id: b.id, bankName: b.bankName, holderName: b.holderName, accountNumber: `•••• ${b.accountLast4}`, status: b.status })), investors, commissions };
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
    const rules = await this.prisma.commissionRule.findMany({ orderBy: [{ createdAt: 'desc' }], include: { plan: { select: { id: true, currentVersion: { select: { name: true } } } } } });
    return {
      enabled: await this.settings.get('commission.enabled'), maxRatePercent: String(await this.settings.get('commission.maxRatePercent')),
      rules: rules.map((r) => ({
        id: r.id, type: r.type, planId: r.planId, planName: r.plan?.currentVersion?.name ?? null, ratePercent: r.ratePercent.toString(), fixedAmount: r.fixedAmount?.toString() ?? null,
        minInvestment: r.minInvestment?.toString() ?? null, startsOn: r.startsOn.toISOString().slice(0, 10), endsOn: r.endsOn?.toISOString().slice(0, 10) ?? null,
      })),
    };
  }
  async createRule(d: { type?: 'DIRECT' | 'REFERRAL'; planId?: string; ratePercent?: string; fixedAmount?: string; minInvestment?: string; startsOn: string; endsOn?: string; reason: string }, a: Actor, ip?: string) {
    if (!d.reason || d.reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please write why.' });
    const type = d.type ?? 'DIRECT';
    if (!!d.ratePercent === !!d.fixedAmount) throw new BadRequestException({ code: 'VALIDATION', field: 'ratePercent', message: 'Enter either a percentage or a fixed amount, not both and not neither.' });
    if (d.ratePercent) {
      const rate = Number(d.ratePercent);
      const max = Number(await this.settings.get('commission.maxRatePercent'));
      if (!(rate > 0 && rate <= max)) throw new BadRequestException({ code: 'VALIDATION', field: 'ratePercent', message: `The commission rate must be more than 0 and not more than ${max} percent (the highest rate set on this screen).` });
    }
    if (d.fixedAmount && !(Number(d.fixedAmount) > 0)) throw new BadRequestException({ code: 'VALIDATION', field: 'fixedAmount', message: 'The fixed amount must be more than 0.' });
    if (d.endsOn && d.endsOn < d.startsOn) throw new BadRequestException({ code: 'VALIDATION', field: 'endsOn', message: 'The end date must be after the start date.' });
    if (d.planId && !(await this.prisma.plan.findUnique({ where: { id: d.planId } }))) throw new BadRequestException({ code: 'VALIDATION', field: 'planId', message: 'That plan does not exist.' });
    const r = await this.prisma.commissionRule.create({ data: {
      type, planId: d.planId ?? null, ratePercent: d.ratePercent ?? '0', fixedAmount: d.fixedAmount ?? null, minInvestment: d.minInvestment ?? null,
      earningEvent: 'INVESTMENT_ACTIVATED', startsOn: new Date(d.startsOn), endsOn: d.endsOn ? new Date(d.endsOn) : null, createdById: a.id } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_RULE_CREATED', recordType: 'CommissionRule', recordId: r.id, newValue: { ...d, type }, reason: d.reason, ipAddress: ip });
    return { id: r.id };
  }
  /** The highest percentage a rule may use. The Super Admin sets it; it is only a guard against typing mistakes. */
  async setMaxRate(value: string, reason: string, a: Actor, ip?: string) {
    if (!reason || reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please write why.' });
    const v = Number(value);
    if (!(v > 0 && v <= 100)) throw new BadRequestException({ code: 'VALIDATION', field: 'maxRatePercent', message: 'Enter a percentage between 0 and 100.' });
    const old = await this.settings.get('commission.maxRatePercent');
    await this.settings.set('commission.maxRatePercent', v);
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_MAX_RATE_CHANGED', recordType: 'Setting', recordId: 'commission.maxRatePercent', oldValue: { value: old as never }, newValue: { value: v }, reason, ipAddress: ip });
    return { maxRatePercent: String(v) };
  }

  // ───────── paid commission that must be taken back ─────────
  async recoveries(status?: string) {
    const rows = await this.prisma.commissionRecovery.findMany({
      where: status ? { status: status as never } : {}, orderBy: { createdAt: 'desc' }, take: 500,
      include: { agent: { select: { fullName: true, user: { select: { email: true, phone: true } } } }, commission: { select: { type: true, paymentReference: true, paidAt: true, ratePercent: true, fixedAmount: true, investment: { select: { id: true, reference: true, amount: true, investor: { select: { fullName: true } }, planVersion: { select: { name: true } } } } } } },
    });
    return rows.map((r) => ({
      id: r.id, status: r.status, amount: rm(r.amount), reason: r.reason, createdAt: r.createdAt.toISOString(), resolvedAt: r.resolvedAt?.toISOString() ?? null, resolutionNote: r.resolutionNote, recoveryReference: r.recoveryReference,
      agent: r.agent.fullName, agentEmail: r.agent.user.email, agentPhone: r.agent.user.phone, commissionId: r.commissionId, type: r.commission.type,
      investmentId: r.commission.investment.id, investment: r.commission.investment.reference, investor: r.commission.investment.investor.fullName, plan: r.commission.investment.planVersion.name, invested: rm(r.commission.investment.amount),
      ratePercent: r.commission.ratePercent.toString(), fixedAmount: r.commission.fixedAmount ? rm(r.commission.fixedAmount) : null, paymentReference: r.commission.paymentReference, paidAt: r.commission.paidAt?.toISOString() ?? null,
    }));
  }
  /** The agent has sent the money back. The company's books take it back in, and the commission is marked reversed. */
  async markRecovered(id: string, d: { proofKey: string; reference: string }, a: Actor, ip?: string) {
    if (!d.proofKey.startsWith('proofs/')) throw new BadRequestException({ code: 'PROOF_REQUIRED', field: 'proofKey', message: 'Upload the proof that the money came back first.' });
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.commissionRecovery.findUnique({ where: { id } });
      if (!r) throw new NotFoundException();
      const done = await tx.commissionRecovery.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'RECOVERED', resolvedAt: new Date(), resolvedById: a.id, recoveryReference: d.reference, proofKey: d.proofKey } });
      if (done.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This recovery is already closed.' });
      const amount = toSen(r.amount.toString());
      await this.ledger.post({ type: 'REVERSAL', idempotencyKey: `commission-recover:${id}`, description: 'Paid commission recovered from the agent', reason: 'Investment reversed', linkedType: 'COMMISSION', linkedId: r.commissionId, createdById: a.id, moves: [
        { from: { type: 'COMMISSION_COST' }, to: { type: 'EXTERNAL' }, amount }, { from: { type: 'EXTERNAL' }, to: { type: 'COMPANY_BANK' }, amount }] }, tx);
      await tx.commission.update({ where: { id: r.commissionId }, data: { status: 'REVERSED', reversalReason: `Recovered from the agent. Reference: ${d.reference}` } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_RECOVERED', recordType: 'CommissionRecovery', recordId: id, newValue: { amount: fromSen(amount), reference: d.reference, commissionId: r.commissionId }, ipAddress: ip }, tx);
      return { ok: true };
    }, { timeout: 30_000 });
  }
  /** The company decides not to take the money back. The commission stays paid and the decision is recorded. */
  async waiveRecovery(id: string, reason: string, a: Actor, ip?: string) {
    if (!reason || reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please write why the money is not being taken back.' });
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.commissionRecovery.findUnique({ where: { id } });
      if (!r) throw new NotFoundException();
      const done = await tx.commissionRecovery.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'WAIVED', resolvedAt: new Date(), resolvedById: a.id, resolutionNote: reason } });
      if (done.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This recovery is already closed.' });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_RECOVERY_WAIVED', recordType: 'CommissionRecovery', recordId: id, reason, newValue: { amount: r.amount.toString(), commissionId: r.commissionId }, ipAddress: ip }, tx);
      return { ok: true };
    }, { timeout: 30_000 });
  }

  /** Ends a rule today. Commissions already earned keep the rate they were calculated with. */
  async endRule(id: string, reason: string, a: Actor, ip?: string) {
    if (!reason || reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please write why.' });
    const r = await this.prisma.commissionRule.findUnique({ where: { id } });
    if (!r) throw new NotFoundException();
    const today = new Date(todayMY());
    const endsOn = r.startsOn > today ? r.startsOn : today;
    await this.prisma.commissionRule.update({ where: { id }, data: { endsOn } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_RULE_ENDED', recordType: 'CommissionRule', recordId: id, oldValue: { endsOn: r.endsOn }, newValue: { endsOn }, reason, ipAddress: ip });
    return { ok: true };
  }

  /** The agent who recruited another agent. Set once by the Super Admin (or from a recruiter code when the agent applies); changes are audited. */
  async setRecruiter(agentId: string, recruiterId: string | null, reason: string, a: Actor, ip?: string) {
    if (!reason || reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please write why.' });
    const ag = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!ag) throw new NotFoundException();
    if (recruiterId) {
      if (recruiterId === agentId) throw new BadRequestException({ code: 'VALIDATION', field: 'recruiterId', message: 'An agent cannot recruit themselves.' });
      const rec = await this.prisma.agent.findUnique({ where: { id: recruiterId } });
      if (!rec || rec.status !== 'APPROVED') throw new BadRequestException({ code: 'VALIDATION', field: 'recruiterId', message: 'The recruiting agent must be an approved agent.' });
      if (rec.recruitedByAgentId === agentId) throw new BadRequestException({ code: 'VALIDATION', field: 'recruiterId', message: 'That agent was recruited by this agent, so this would be a loop.' });
    }
    await this.prisma.agent.update({ where: { id: agentId }, data: { recruitedByAgentId: recruiterId } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'AGENT_RECRUITER_CHANGED', recordType: 'Agent', recordId: agentId, oldValue: { recruiter: ag.recruitedByAgentId }, newValue: { recruiter: recruiterId }, reason, ipAddress: ip });
    return { ok: true };
  }

  async commissionsFor(agentId?: string, status?: string, f: { type?: string; from?: string; to?: string; planId?: string; search?: string } = {}, forAgent = false) {
    const where: Record<string, unknown> = { ...(agentId ? { agentId } : {}), ...(status ? { status } : {}), ...(f.type ? { type: f.type } : {}) };
    if (f.from || f.to) where.createdAt = { gte: f.from ? new Date(f.from) : undefined, lt: f.to ? new Date(new Date(f.to).getTime() + 86_400_000) : undefined };
    if (f.planId) where.investment = { planVersion: { planId: f.planId } };
    const rows = await this.prisma.commission.findMany({
      where, orderBy: { createdAt: 'desc' }, take: 1000,
      include: {
        agent: { select: { fullName: true, referralCode: true, recruitedBy: { select: { fullName: true } } } }, sourceAgent: { select: { fullName: true } },
        investment: { select: { id: true, reference: true, amount: true, investor: { select: { fullName: true } }, planVersion: { select: { name: true } } } },
      },
    });
    const q = f.search?.trim().toLowerCase();
    return rows.filter((c) => !q || [c.agent.fullName, c.investment.reference, c.investment.investor.fullName, c.paymentReference ?? ''].some((x) => x.toLowerCase().includes(q))).map((c) => ({
      id: c.id, type: c.type, agent: c.agent.fullName, agentCode: c.agent.referralCode, referredBy: c.agent.recruitedBy?.fullName ?? null, sourceAgent: c.sourceAgent?.fullName ?? null,
      // A recruiting agent sees the amounts and the recruited agent, but not the name of that agent's customer.
      investor: forAgent && c.type === 'REFERRAL' ? `Customer of ${c.sourceAgent?.fullName ?? 'a recruited agent'}` : c.investment.investor.fullName,
      investment: c.investment.reference, investmentId: c.investment.id, plan: c.investment.planVersion.name, invested: rm(c.investment.amount),
      ratePercent: c.ratePercent.toString(), fixedAmount: c.fixedAmount ? rm(c.fixedAmount) : null, amount: rm(c.amount), status: c.status,
      paymentReference: c.paymentReference, paidAt: c.paidAt?.toISOString() ?? null, reversalReason: c.reversalReason, createdAt: c.createdAt.toISOString(),
    }));
  }

  /** Totals per agent and type, for the statement. */
  async commissionStatement(f: { agentId?: string; from?: string; to?: string }) {
    const rows = await this.commissionsFor(f.agentId, undefined, { from: f.from, to: f.to });
    const out = new Map<string, { agent: string; type: string; count: number; pending: bigint; approved: bigint; paid: bigint; reversed: bigint }>();
    for (const r of rows) {
      const k = `${r.agent}|${r.type}`;
      const e = out.get(k) ?? { agent: r.agent, type: r.type, count: 0, pending: 0n, approved: 0n, paid: 0n, reversed: 0n };
      e.count++; const key = r.status.toLowerCase() as 'pending' | 'approved' | 'paid' | 'reversed'; e[key] += toSen(r.amount);
      out.set(k, e);
    }
    return [...out.values()].map((e) => ({ ...e, pending: fromSen(e.pending), approved: fromSen(e.approved), paid: fromSen(e.paid), reversed: fromSen(e.reversed) }));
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
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_APPROVED', recordType: 'Commission', recordId: id, newValue: { amount: fromSen(amount), type: c.type }, ipAddress: ip }, tx);
      return { ok: true };
    }, { timeout: 30_000 });
  }

  async payCommission(id: string, d: { proofKey: string; paymentReference: string }, a: Actor, ip?: string) {
    if (!d.proofKey.startsWith('proofs/')) throw new BadRequestException({ code: 'PROOF_REQUIRED', field: 'proofKey', message: 'Upload the proof of the bank transfer first.' });
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.commission.findUnique({ where: { id }, include: { agent: true } });
      if (!c) throw new NotFoundException();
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
      const r = await this.commission.reverse(tx, id, reason, a, ip);
      if (r === 'MISSING') throw new NotFoundException();
      if (r === 'LOCKED') throw new ConflictException({ code: 'WRONG_STATE', message: 'A paid commission cannot be reversed here.' });
      return { ok: true };
    }, { timeout: 30_000 });
  }

  /** Reverses both the direct and the referral commission of one investment. */
  async reverseInvestmentCommissions(investmentId: string, reason: string, a: Actor, ip?: string) {
    if (!reason || reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please give a reason.' });
    return this.prisma.$transaction((tx) => this.commission.reverseForInvestment(tx, investmentId, reason, a, ip), { timeout: 30_000 });
  }

  /** The agents this agent recruited, and what they earned the agent. */
  async myRecruits(agentId: string) {
    const rec = await this.prisma.agent.findMany({ where: { recruitedByAgentId: agentId }, orderBy: { createdAt: 'desc' }, select: { id: true, fullName: true, status: true, createdAt: true, _count: { select: { investors: true } } } });
    const earned = await this.prisma.commission.groupBy({ by: ['sourceAgentId', 'status'], where: { agentId, type: 'REFERRAL' }, _sum: { amount: true } });
    return rec.map((r) => ({ name: r.fullName, status: r.status, joined: r.createdAt.toISOString().slice(0, 10), customers: r._count.investors,
      referralCommission: Object.fromEntries(['PENDING', 'APPROVED', 'PAID', 'REVERSED'].map((st) => [st.toLowerCase(), rm(earned.find((e) => e.sourceAgentId === r.id && e.status === st)?._sum.amount ?? 0)])) }));
  }

  // ───────── the agent's own view (never ID numbers, addresses or bank details of investors) ─────────
  async me(userId: string) { return this.prisma.agent.findUniqueOrThrow({ where: { userId } }); }

  async summary(agentId: string) {
    const rows = await this.portfolio.directory(undefined, agentId);
    const sum = (k: 'invested' | 'profitReceived' | 'loss') => fromSen(rows.reduce((s, r) => s + toSen(r[k]), 0n));
    const byStatus = await this.prisma.commission.groupBy({ by: ['type', 'status'], where: { agentId }, _sum: { amount: true } });
    const c = (s: string, type?: string) => fromSen(byStatus.filter((x) => x.status === s && (!type || x.type === type)).reduce((t, x) => t + toSen((x._sum.amount ?? 0).toString()), 0n));
    const split = (type: string) => ({ pending: c('PENDING', type), approved: c('APPROVED', type), paid: c('PAID', type), reversed: c('REVERSED', type) });
    const base = { investors: rows.length, invested: sum('invested'), profitReceived: sum('profitReceived'), loss: sum('loss'), commission: { pending: c('PENDING'), approved: c('APPROVED'), paid: c('PAID'), reversed: c('REVERSED') }, directCommission: split('DIRECT'), referralCommission: split('REFERRAL') };
    const [kycApproved, active, newest, upcoming, registrations] = await Promise.all([
      this.prisma.investor.count({ where: { agentId, kycStatus: 'APPROVED' } }),
      this.prisma.investment.count({ where: { agentId, status: 'ACTIVE' } }),
      this.prisma.investor.findMany({ where: { agentId }, orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, fullName: true, createdAt: true, kycStatus: true } }),
      this.prisma.investment.findMany({ where: { agentId, status: 'ACTIVE', maturityDate: { gte: new Date() } }, orderBy: { maturityDate: 'asc' }, take: 5, include: { investor: { select: { fullName: true } } } }),
      this.prisma.investor.count({ where: { agentId } }),
    ]);
    return {
      ...base, customers: registrations, kycApprovedCustomers: kycApproved, activeInvestments: active,
      newestCustomers: newest.map((n) => ({ id: n.id, name: n.fullName, joined: n.createdAt.toISOString().slice(0, 10), kycStatus: n.kycStatus })),
      upcomingMaturities: upcoming.map((u) => ({ reference: u.reference, customer: u.investor.fullName, amount: rm(u.amount), maturityDate: u.maturityDate!.toISOString().slice(0, 10) })),
    };
  }

  /** Registrations, approved customers, investments and invested amount by month (PDF 8.3 Performance). */
  async performance(agentId: string, from?: string, to?: string) {
    const range = { gte: from ? new Date(from) : undefined, lt: to ? new Date(new Date(to).getTime() + 86_400_000) : undefined };
    const [inv, investments] = await Promise.all([
      this.prisma.investor.findMany({ where: { agentId, createdAt: range }, select: { createdAt: true, kycStatus: true } }),
      this.prisma.investment.findMany({ where: { agentId, createdAt: range, status: { notIn: ['CANCELLED', 'REJECTED'] } }, select: { createdAt: true, amount: true } }),
    ]);
    const m = new Map<string, { month: string; registrations: number; approvedCustomers: number; investments: number; invested: bigint }>();
    const at = (d: Date) => { const k = d.toISOString().slice(0, 7); if (!m.has(k)) m.set(k, { month: k, registrations: 0, approvedCustomers: 0, investments: 0, invested: 0n }); return m.get(k)!; };
    for (const i of inv) { const r = at(i.createdAt); r.registrations++; if (i.kycStatus === 'APPROVED') r.approvedCustomers++; }
    for (const i of investments) { const r = at(i.createdAt); r.investments++; r.invested += toSen(i.amount.toString()); }
    return [...m.values()].sort((a, b) => b.month.localeCompare(a.month)).map((r) => ({ ...r, invested: fromSen(r.invested) }));
  }

  /** Every investment of this agent's customers. Never any wallet, ID or bank detail. */
  async customerInvestments(agentId: string, f: { customerId?: string; planId?: string; status?: string; from?: string; to?: string }) {
    const rows = await this.prisma.investment.findMany({
      where: { agentId, investorId: f.customerId, status: f.status as never, planVersion: f.planId ? { planId: f.planId } : undefined,
        createdAt: { gte: f.from ? new Date(f.from) : undefined, lt: f.to ? new Date(new Date(f.to).getTime() + 86_400_000) : undefined } },
      orderBy: { createdAt: 'desc' }, take: 500, include: { investor: { select: { id: true, fullName: true } }, planVersion: { select: { name: true, planId: true } } },
    });
    return rows.map((r) => ({ id: r.id, customerId: r.investor.id, customer: r.investor.fullName, reference: r.reference, plan: r.planVersion.name, planId: r.planVersion.planId, amount: rm(r.amount), startDate: r.startDate?.toISOString().slice(0, 10) ?? null, maturityDate: r.maturityDate?.toISOString().slice(0, 10) ?? null, status: r.status }));
  }
  async myInvestors(agentId: string, search?: string) {
    const rows = await this.portfolio.directory(search, agentId);
    // Contact details are partly hidden for agents (PDF 7.3).
    const hideEmail = (e: string) => e.replace(/^(.{2}).*(@.*)$/, '$1\u2022\u2022\u2022$2');
    const hidePhone = (p: string) => (p.length > 4 ? `${p.slice(0, 3)}\u2022\u2022\u2022\u2022${p.slice(-3)}` : '\u2022\u2022\u2022\u2022');
    return rows.map(({ id, name, email, phone, country, joined, investments, invested, profitReceived, profitPending, loss, netResult, netIsLoss, kycStatus }) => ({ id, name, email: hideEmail(email), phone: hidePhone(phone), country, joined, investments, invested, profitReceived, profitPending, loss, netResult, netIsLoss, kycStatus }));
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
