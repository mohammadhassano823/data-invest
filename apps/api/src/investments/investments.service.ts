import { CommissionService } from '../agent/commission.service';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { addDays, fromSen, project, todayMY, toSen } from '@datainvest/shared';
import { Prisma } from '../generated/prisma/client';
import type { InvestmentStatus, Role } from '../generated/prisma/enums';
import { AccessService } from '../common/services/access.service';
import { AuditService } from '../common/services/audit.service';
import { ReferenceService } from '../common/services/reference.service';
import { rm } from '../common/money';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlansService, termsOf } from '../plans/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReturnsService } from '../returns/returns.service';
import type { CreateInvestmentDto } from './investments.dto';

type Actor = { id: string; role: Role };
// Statuses that use up a plan's capacity and the investor's limit.
const HOLDING: InvestmentStatus[] = ['PENDING', 'PAYMENT_PENDING', 'UNDER_REVIEW', 'ACTIVE', 'MATURED', 'RETURN_PROCESSING'];
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

@Injectable()
export class InvestmentsService {
  constructor(
    private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly access: AccessService,
    private readonly refs: ReferenceService, private readonly audit: AuditService, private readonly notes: NotificationsService,
    private readonly plans: PlansService, private readonly returns: ReturnsService,
    private readonly commissions: CommissionService,
  ) {}

  private view(i: Prisma.InvestmentGetPayload<{ include: { planVersion: true; returns: true } }>) {
    return {
      id: i.id, reference: i.reference, status: i.status, planName: i.planVersion.name, amount: rm(i.amount),
      projectedProfit: rm(i.projectedProfit), totalReturn: fromSen(toSen(i.amount.toString()) + toSen(i.projectedProfit.toString())),
      startDate: day(i.startDate), maturityDate: day(i.maturityDate), rejectionReason: i.rejectionReason, createdAt: i.createdAt,
      returns: i.returns.sort((a, b) => a.number - b.number).map((r) => ({ number: r.number, dueDate: day(r.dueDate), profit: rm(r.profit), principal: rm(r.principal), status: r.status })),
    };
  }

  // ───────── investor ─────────
  async create(userId: string, dto: CreateInvestmentDto, ip?: string) {
    if (!dto.acceptTerms) throw new BadRequestException({ code: 'TERMS_REQUIRED', field: 'acceptTerms', message: 'Please accept the plan terms to continue.' });
    const investor = await this.access.investorForMoney(userId);
    const plan = await this.prisma.plan.findFirst({ where: { id: dto.planId, status: 'ACTIVE', isPublic: true }, include: { currentVersion: true } });
    const v = plan?.currentVersion;
    const now = new Date();
    if (!plan || !v || (v.opensAt && v.opensAt > now) || (v.closesAt && v.closesAt <= now)) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'This plan is not available.' });
    }
    if (v.id !== dto.planVersionId) {
      throw new ConflictException({ code: 'PLAN_CHANGED', message: 'This plan was updated. Please review the new terms and try again.' });
    }
    if (v.allowedCountries.length && !v.allowedCountries.includes(investor.country.toUpperCase())) {
      throw new ForbiddenException({ code: 'COUNTRY_NOT_ALLOWED', message: 'This plan is not open in your country.' });
    }
    const amount = toSen(dto.amount);
    const pr = this.plans.projectionFor(v, amount); // checks range and step, and gives the figures the investor saw
    const projectedProfit = toSen(pr.totalProfit);

    const inv = await this.prisma.$transaction(async (tx) => {
      // One at a time per plan, so two investors cannot both take the last of the capacity.
      await tx.$queryRaw`SELECT id FROM "Plan" WHERE id = ${plan.id} FOR UPDATE`;
      const held = await tx.investment.aggregate({ where: { planVersion: { planId: plan.id }, status: { in: HOLDING } }, _sum: { amount: true } });
      const mine = await tx.investment.aggregate({ where: { investorId: investor.id, planVersion: { planId: plan.id }, status: { in: HOLDING } }, _sum: { amount: true } });
      const heldSen = toSen((held._sum.amount ?? 0).toString());
      const mineSen = toSen((mine._sum.amount ?? 0).toString());
      if (heldSen + amount > toSen(v.totalCapacity.toString())) {
        throw new UnprocessableEntityException({ code: 'PLAN_FULL', message: 'This plan has no room left for this amount.' });
      }
      if (mineSen + amount > toSen(v.perInvestorLimit.toString())) {
        throw new UnprocessableEntityException({ code: 'INVESTOR_LIMIT', message: `You can invest up to RM ${rm(v.perInvestorLimit)} in this plan.` });
      }
      const reference = await this.refs.next('INV', tx);
      const acceptedTerms = {
        planCode: plan.code, planVersionId: v.id, version: v.version, name: v.name, amount: fromSen(amount),
        totalProfit: pr.totalProfit, totalReturn: pr.totalReturn, durationValue: v.durationValue, durationUnit: v.durationUnit,
        startRule: v.startRule, payoutTiming: v.payoutTiming, principalRule: v.principalRule, schedulePreview: pr.schedule,
        planTerms: v.planTerms, riskDisclosure: v.riskDisclosure, acceptedAt: now.toISOString(),
      };
      const created = await tx.investment.create({
        data: {
          reference, investorId: investor.id, planVersionId: v.id, amount: fromSen(amount), projectedProfit: fromSen(projectedProfit),
          fundingSource: 'WALLET', status: 'UNDER_REVIEW', acceptedTerms, acceptedAt: now, acceptedIp: ip, agentId: investor.agentId,
        },
        include: { planVersion: true, returns: true },
      });
      // The amount is held for this request until the admin decides.
      await this.ledger.post({
        type: 'RESERVE', idempotencyKey: `invest-reserve:${created.id}`, description: `Investment ${reference}`,
        linkedType: 'INVESTMENT', linkedId: created.id, createdById: userId,
        moves: [{ from: { type: 'INVESTOR_AVAILABLE', userId }, to: { type: 'INVESTOR_RESERVED', userId }, amount }],
      }, tx);
      await tx.statusHistory.createMany({ data: [
        { entityType: 'INVESTMENT', entityId: created.id, toStatus: 'PENDING', actorId: userId },
        { entityType: 'INVESTMENT', entityId: created.id, fromStatus: 'PENDING', toStatus: 'UNDER_REVIEW', actorId: userId },
      ] });
      return created;
    });
    // The Super Admins get the investor's name, email, phone and what they want to invest in.
    try {
      const who = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, phone: true, investor: { select: { fullName: true } } } });
      const admins = await this.prisma.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } });
      const name = who?.investor?.fullName ?? who?.email ?? 'An investor';
      for (const a of admins) {
        await this.notes.notify({ userId: a.id, type: 'INVESTMENT', title: `${name} wants to invest RM ${rm(inv.amount)}`, message: `${name}. Email: ${who?.email ?? ''}. Phone: ${who?.phone ?? ''}. Plan: ${v.name}. Amount: RM ${rm(inv.amount)}. Reference: ${inv.reference}. Please check the payment and approve.`, link: '/admin/approvals', push: true, email: true });
      }
    } catch { /* a notification problem must never lose the investment */ }
    return this.view(inv);
  }

  async mine(userId: string) {
    const i = await this.access.investorOf(userId);
    const rows = await this.prisma.investment.findMany({ where: { investorId: i.id }, orderBy: { createdAt: 'desc' }, include: { planVersion: true, returns: true } });
    return rows.map((r) => this.view(r));
  }

  async myOne(userId: string, id: string) {
    const i = await this.access.investorOf(userId);
    const r = await this.prisma.investment.findFirst({ where: { id, investorId: i.id }, include: { planVersion: true, returns: true } });
    if (!r) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found.' });
    const history = await this.prisma.statusHistory.findMany({ where: { entityType: 'INVESTMENT', entityId: id }, orderBy: { createdAt: 'asc' }, select: { fromStatus: true, toStatus: true, reason: true, createdAt: true } });
    return { ...this.view(r), acceptedTerms: r.acceptedTerms, acceptedAt: r.acceptedAt, history };
  }

  /** The investor may cancel before the admin has approved. The held money goes back to the wallet. */
  async cancel(userId: string, id: string) {
    const inv = await this.access.investorOf(userId);
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.investment.updateMany({ where: { id, investorId: inv.id, status: { in: ['PENDING', 'PAYMENT_PENDING', 'UNDER_REVIEW'] } }, data: { status: 'CANCELLED' } });
      if (r.count === 0) {
        const exists = await tx.investment.findFirst({ where: { id, investorId: inv.id } });
        if (!exists) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found.' });
        throw new ConflictException({ code: 'WRONG_STATE', message: 'This investment can no longer be cancelled.' });
      }
      const i = await tx.investment.findUniqueOrThrow({ where: { id } });
      await this.release(tx, i.id, userId, toSen(i.amount.toString()), userId, 'cancel');
      await tx.statusHistory.create({ data: { entityType: 'INVESTMENT', entityId: id, fromStatus: 'UNDER_REVIEW', toStatus: 'CANCELLED', actorId: userId } });
      return { ok: true };
    }).then(() => this.myOne(userId, id));
  }

  private release(tx: Prisma.TransactionClient, investmentId: string, userId: string, amount: bigint, actorId: string, why: string) {
    return this.ledger.post({
      type: 'RELEASE', idempotencyKey: `invest-release:${investmentId}`, description: `Investment ${why}`,
      linkedType: 'INVESTMENT', linkedId: investmentId, createdById: actorId,
      moves: [{ from: { type: 'INVESTOR_RESERVED', userId }, to: { type: 'INVESTOR_AVAILABLE', userId }, amount }],
    }, tx);
  }

  // ───────── admin ─────────
  async adminList(status?: string) {
    const rows = await this.prisma.investment.findMany({
      where: status ? { status: status as InvestmentStatus } : undefined, orderBy: { createdAt: 'desc' }, take: 200,
      include: { planVersion: true, returns: true, investor: { select: { fullName: true } } },
    });
    return rows.map((r) => ({ ...this.view(r), investorName: r.investor.fullName }));
  }

  async adminGet(id: string) {
    const r = await this.prisma.investment.findUnique({ where: { id }, include: { planVersion: true, returns: true, investor: { select: { fullName: true, kycStatus: true, country: true, userId: true } } } });
    if (!r) throw new NotFoundException();
    const history = await this.prisma.statusHistory.findMany({ where: { entityType: 'INVESTMENT', entityId: id }, orderBy: { createdAt: 'asc' } });
    return { ...this.view(r), investorName: r.investor.fullName, kycStatus: r.investor.kycStatus, acceptedTerms: r.acceptedTerms, acceptedAt: r.acceptedAt, history };
  }

  /** Under review -> Active: terms lock, dates are set and the return schedule is created. */
  async approve(id: string, a: Actor, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const i = await tx.investment.findUnique({ where: { id }, include: { planVersion: true, investor: true } });
      if (!i) throw new NotFoundException();
      if (i.status === 'ACTIVE') return { ok: true, alreadyActive: true };
      const v = i.planVersion;
      const amount = toSen(i.amount.toString());
      const start = v.startRule === 'FIXED_DATE' && v.fixedStartDate ? day(v.fixedStartDate)! : todayMY();
      const pr = project(amount, termsOf(v), start);
      if (pr.totalProfit !== toSen(i.projectedProfit.toString())) {
        throw new ConflictException({ code: 'TERMS_MISMATCH', message: 'The profit for these dates differs from what the investor accepted. Please reject this request with a note.' });
      }
      const r = await tx.investment.updateMany({ where: { id, status: 'UNDER_REVIEW' }, data: { status: 'ACTIVE', startDate: new Date(pr.startDate), maturityDate: new Date(pr.maturityDate) } });
      if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only an investment that is under review can be approved.' });
      await tx.returnSchedule.createMany({ data: pr.schedule.map((s) => ({ investmentId: id, number: s.number, dueDate: new Date(s.dueDate), profit: fromSen(s.profit), principal: fromSen(s.principal) })) });
      await this.ledger.post({
        type: 'INVESTMENT_ACTIVATED', idempotencyKey: `invest-activate:${id}`, description: `Investment ${i.reference} is active`,
        linkedType: 'INVESTMENT', linkedId: id, createdById: a.id,
        moves: [{ from: { type: 'INVESTOR_RESERVED', userId: i.investor.userId }, to: { type: 'INVESTOR_INVESTED', userId: i.investor.userId }, amount }],
      }, tx);
      await tx.statusHistory.create({ data: { entityType: 'INVESTMENT', entityId: id, fromStatus: 'UNDER_REVIEW', toStatus: 'ACTIVE', actorId: a.id } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'INVESTMENT_APPROVED', recordType: 'Investment', recordId: id, newValue: { start: pr.startDate, maturity: pr.maturityDate }, ipAddress: ip }, tx);
      await this.notes.notify({ userId: i.investor.userId, type: 'INVESTMENT', title: 'Investment active', message: `Your investment ${i.reference} is active. It matures on ${pr.maturityDate}.`, link: `/investor/investments/${id}` }, tx);
      await this.commissions.accrue(tx, id);
      return { ok: true, alreadyActive: false };
    }, { timeout: 30_000, maxWait: 10_000 });
  }

  async reject(id: string, a: Actor, reason: string | undefined, ip?: string) {
    if (!reason || reason.trim().length < 3) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'note', message: 'Please give a reason. The investor will see it.' });
    return this.prisma.$transaction(async (tx) => {
      const i = await tx.investment.findUnique({ where: { id }, include: { investor: true } });
      if (!i) throw new NotFoundException();
      const r = await tx.investment.updateMany({ where: { id, status: { in: ['PENDING', 'PAYMENT_PENDING', 'UNDER_REVIEW'] } }, data: { status: 'REJECTED', rejectionReason: reason } });
      if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This investment can no longer be rejected.' });
      await this.release(tx, id, i.investor.userId, toSen(i.amount.toString()), a.id, 'rejected');
      await tx.statusHistory.create({ data: { entityType: 'INVESTMENT', entityId: id, fromStatus: 'UNDER_REVIEW', toStatus: 'REJECTED', actorId: a.id, reason } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'INVESTMENT_REJECTED', recordType: 'Investment', recordId: id, reason, ipAddress: ip }, tx);
      await this.notes.notify({ userId: i.investor.userId, type: 'INVESTMENT', title: 'Investment not approved', message: `Your investment ${i.reference} was not approved: ${reason}. The money is back in your wallet.`, link: '/investor/wallet' }, tx);
      return { ok: true };
    });
  }

  // ───────── daily job ─────────
  /** Marks investments that reached their maturity date and returns that are now due. Safe to run again. */
  async runDaily(today: string = todayMY()) {
    const date = new Date(today);
    const due = await this.prisma.returnSchedule.updateMany({ where: { status: 'SCHEDULED', dueDate: { lte: date }, investment: { status: { in: ['ACTIVE', 'MATURED', 'RETURN_PROCESSING'] } } }, data: { status: 'DUE' } });
    const matured = await this.prisma.investment.findMany({ where: { status: 'ACTIVE', maturityDate: { lte: date } }, select: { id: true } });
    for (const m of matured) {
      await this.prisma.$transaction(async (tx) => {
        const r = await tx.investment.updateMany({ where: { id: m.id, status: 'ACTIVE' }, data: { status: 'MATURED' } });
        if (r.count) await tx.statusHistory.create({ data: { entityType: 'INVESTMENT', entityId: m.id, fromStatus: 'ACTIVE', toStatus: 'MATURED' } });
      });
    }
    await this.returns.autoRealizeZeroProfit();
    return { returnsNowDue: due.count, investmentsMatured: matured.length, today, tomorrow: addDays(today, 1) };
  }
}
