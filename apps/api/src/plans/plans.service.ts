import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { fromSen, project, todayMY, toSen, validateTerms, type PlanTerms, type Sen } from '@datainvest/shared';
import type { PlanVersion } from '../generated/prisma/client';
import type { Role } from '../generated/prisma/enums';
import { rm } from '../common/money';
import { AuditService } from '../common/services/audit.service';
import { SettingsService } from '../common/services/settings.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import type { PlanDto, PreviewDto } from './plans.dto';

export const termsOf = (v: PlanVersion): PlanTerms => ({
  amountFixed: v.amountFixed,
  profitMethod: v.profitMethod,
  roiPercent: v.roiPercent?.toString(),
  fixedProfit: v.fixedProfit?.toString(),
  profitPeriod: v.profitPeriod ?? undefined,
  durationValue: v.durationValue,
  durationUnit: v.durationUnit,
  payoutTiming: v.payoutTiming,
  principalRule: v.principalRule,
});

const str = (d: { toString(): string } | null | undefined) => (d == null ? null : rm(d));
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** What investors see. Money as text, dates as YYYY-MM-DD. */
export function versionView(v: PlanVersion) {
  return {
    versionId: v.id, version: v.version, name: v.name, description: v.description, imageKey: v.imageKey,
    amountFixed: v.amountFixed, minAmount: str(v.minAmount), maxAmount: str(v.maxAmount), amountStep: str(v.amountStep),
    profitMethod: v.profitMethod, roiPercent: v.roiPercent == null ? null : v.roiPercent.toString(), fixedProfit: str(v.fixedProfit), profitPeriod: v.profitPeriod,
    durationValue: v.durationValue, durationUnit: v.durationUnit, startRule: v.startRule, fixedStartDate: day(v.fixedStartDate),
    payoutTiming: v.payoutTiming, principalRule: v.principalRule,
    perInvestorLimit: str(v.perInvestorLimit), opensAt: v.opensAt, closesAt: v.closesAt,
    planTerms: v.planTerms, riskDisclosure: v.riskDisclosure,
  };
}

@Injectable()
export class PlansService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly storage: StorageService, private readonly settings: SettingsService) {}

  // ───────── checks shared by create and update ─────────
  private check(dto: PlanDto) {
    const min = toSen(dto.minAmount);
    const max = toSen(dto.maxAmount);
    if (min <= 0n) throw new BadRequestException({ code: 'VALIDATION', field: 'minAmount', message: 'Minimum amount must be more than zero.' });
    if (max < min) throw new BadRequestException({ code: 'VALIDATION', field: 'maxAmount', message: 'Maximum amount cannot be less than the minimum.' });
    if (dto.amountFixed && min !== max) throw new BadRequestException({ code: 'VALIDATION', field: 'maxAmount', message: 'A fixed-amount plan needs the same minimum and maximum.' });
    if (dto.amountStep && toSen(dto.amountStep) <= 0n) throw new BadRequestException({ code: 'VALIDATION', field: 'amountStep', message: 'Step must be more than zero.' });
    if (toSen(dto.perInvestorLimit) < max) throw new BadRequestException({ code: 'VALIDATION', field: 'perInvestorLimit', message: 'Limit per investor cannot be below the maximum amount.' });
    if (toSen(dto.totalCapacity) < toSen(dto.perInvestorLimit)) throw new BadRequestException({ code: 'VALIDATION', field: 'totalCapacity', message: 'Total capacity cannot be below the limit per investor.' });
    if (dto.startRule === 'FIXED_DATE' && !dto.fixedStartDate) throw new BadRequestException({ code: 'VALIDATION', field: 'fixedStartDate', message: 'Choose the fixed start date.' });
    if (dto.opensAt && dto.closesAt && new Date(dto.closesAt) <= new Date(dto.opensAt)) throw new BadRequestException({ code: 'VALIDATION', field: 'closesAt', message: 'Closing time must be after opening time.' });
    const terms: PlanTerms = {
      amountFixed: dto.amountFixed, profitMethod: dto.profitMethod, roiPercent: dto.roiPercent, fixedProfit: dto.fixedProfit,
      profitPeriod: dto.profitPeriod, durationValue: dto.durationValue, durationUnit: dto.durationUnit,
      payoutTiming: dto.payoutTiming, principalRule: dto.principalRule,
    };
    const err = validateTerms(terms);
    if (err) throw new BadRequestException({ code: 'VALIDATION', message: err });
    try { project(min, terms, todayMY()); } catch (e) { throw new BadRequestException({ code: 'VALIDATION', message: (e as Error).message }); }
  }

  private data(dto: PlanDto) {
    return {
      name: dto.name, description: dto.description, imageKey: dto.imageKey ?? null, amountFixed: dto.amountFixed,
      minAmount: dto.minAmount, maxAmount: dto.maxAmount, amountStep: dto.amountStep ?? null,
      profitMethod: dto.profitMethod, roiPercent: dto.profitMethod === 'FIXED_AMOUNT' ? null : (dto.roiPercent ?? null),
      fixedProfit: dto.profitMethod === 'FIXED_AMOUNT' ? (dto.fixedProfit ?? null) : null,
      profitPeriod: dto.profitMethod === 'PERCENT_PER_PERIOD' ? (dto.profitPeriod ?? null) : null,
      durationValue: dto.durationValue, durationUnit: dto.durationUnit, startRule: dto.startRule,
      fixedStartDate: dto.fixedStartDate ? new Date(dto.fixedStartDate) : null,
      payoutTiming: dto.payoutTiming, principalRule: dto.principalRule,
      totalCapacity: dto.totalCapacity, perInvestorLimit: dto.perInvestorLimit,
      opensAt: dto.opensAt ? new Date(dto.opensAt) : null, closesAt: dto.closesAt ? new Date(dto.closesAt) : null,
      allowedCountries: dto.allowedCountries.map((c) => c.trim().toUpperCase()),
      planTerms: dto.planTerms, riskDisclosure: dto.riskDisclosure,
    };
  }

  // ───────── admin ─────────
  async create(dto: PlanDto, actor: { id: string; role: Role }, ip?: string) {
    this.check(dto);
    const code = `PLN-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 36 ** 2).toString(36).toUpperCase()}`;
    const plan = await this.prisma.$transaction(async (tx) => {
      const p = await tx.plan.create({ data: { code, isPublic: dto.isPublic, category: dto.category ?? null, status: 'DRAFT' } });
      await tx.planVersion.create({ data: { planId: p.id, version: 1, createdById: actor.id, ...this.data(dto) } });
      await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'PLAN_CREATED', recordType: 'Plan', recordId: p.id, newValue: { code, name: dto.name }, ipAddress: ip }, tx);
      return p;
    });
    return this.adminGet(plan.id);
  }

  private async draftOf(planId: string) {
    const v = await this.prisma.planVersion.findFirst({ where: { planId, publishedAt: null }, orderBy: { version: 'desc' } });
    if (!v) throw new ConflictException({ code: 'NO_DRAFT', message: 'This plan has no draft. Create a new version first.' });
    return v;
  }

  async updateDraft(planId: string, dto: PlanDto, actor: { id: string; role: Role }, ip?: string) {
    await this.mustExist(planId);
    this.check(dto);
    const draft = await this.draftOf(planId);
    await this.prisma.$transaction(async (tx) => {
      await tx.planVersion.update({ where: { id: draft.id }, data: this.data(dto) });
      await tx.plan.update({ where: { id: planId }, data: { isPublic: dto.isPublic, category: dto.category ?? null } });
      await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'PLAN_DRAFT_UPDATED', recordType: 'Plan', recordId: planId, newValue: { version: draft.version }, ipAddress: ip }, tx);
    });
    return this.adminGet(planId);
  }

  /** Publishing locks the version for good (rule 4). */
  async publish(planId: string, actor: { id: string; role: Role }, ip?: string) {
    const plan = await this.mustExist(planId);
    const draft = await this.draftOf(planId);
    const opensLater = draft.opensAt !== null && draft.opensAt > new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.planVersion.update({ where: { id: draft.id }, data: { publishedAt: new Date() } });
      await tx.plan.update({ where: { id: planId }, data: { currentVersionId: draft.id, status: opensLater ? 'SCHEDULED' : 'ACTIVE' } });
      await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'PLAN_PUBLISHED', recordType: 'Plan', recordId: planId, oldValue: { version: plan.currentVersionId }, newValue: { version: draft.version }, ipAddress: ip }, tx);
    });
    return this.adminGet(planId);
  }

  /** A change to a published plan is a new version; running investments keep the old one (rule 4). */
  async newVersion(planId: string, actor: { id: string; role: Role }, ip?: string) {
    const plan = await this.mustExist(planId);
    const open = await this.prisma.planVersion.findFirst({ where: { planId, publishedAt: null } });
    if (open) throw new ConflictException({ code: 'DRAFT_EXISTS', message: 'There is already a draft for this plan.' });
    if (!plan.currentVersionId) throw new ConflictException({ code: 'NOT_PUBLISHED', message: 'Publish the plan first.' });
    const cur = await this.prisma.planVersion.findUniqueOrThrow({ where: { id: plan.currentVersionId } });
    const { id: _id, createdAt: _c, publishedAt: _p, version, createdById: _by, ...rest } = cur;
    await this.prisma.$transaction(async (tx) => {
      await tx.planVersion.create({ data: { ...rest, version: version + 1, createdById: actor.id } });
      await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'PLAN_NEW_VERSION', recordType: 'Plan', recordId: planId, newValue: { version: version + 1 }, ipAddress: ip }, tx);
    });
    return this.adminGet(planId);
  }

  async setStatus(planId: string, status: 'ACTIVE' | 'PAUSED' | 'CLOSED', reason: string | undefined, actor: { id: string; role: Role }, ip?: string) {
    const plan = await this.mustExist(planId);
    if (!plan.currentVersionId) throw new ConflictException({ code: 'NOT_PUBLISHED', message: 'Publish the plan first.' });
    if (plan.status === 'CLOSED') throw new ConflictException({ code: 'PLAN_CLOSED', message: 'A closed plan cannot be reopened. Create a new plan.' });
    await this.prisma.$transaction(async (tx) => {
      await tx.plan.update({ where: { id: planId }, data: { status } });
      await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'PLAN_STATUS_CHANGED', recordType: 'Plan', recordId: planId, oldValue: { status: plan.status }, newValue: { status }, reason, ipAddress: ip }, tx);
    });
    return this.adminGet(planId);
  }

  async adminList() {
    const plans = await this.prisma.plan.findMany({ orderBy: { createdAt: 'desc' }, include: { currentVersion: true, versions: { orderBy: { version: 'desc' }, take: 1 } } });
    const inv = await this.prisma.investment.findMany({ where: { status: { in: ['PENDING', 'PAYMENT_PENDING', 'UNDER_REVIEW', 'ACTIVE', 'MATURED', 'RETURN_PROCESSING', 'COMPLETED'] } }, select: { investorId: true, amount: true, planVersion: { select: { planId: true } } } });
    return plans.map((p) => {
      const v = p.currentVersion ?? p.versions[0];
      const mine = inv.filter((i) => i.planVersion.planId === p.id);
      const used = mine.reduce((s, i) => s + toSen(i.amount.toString()), 0n);
      const cap = v ? toSen(v.totalCapacity.toString()) : 0n;
      return {
        id: p.id, code: p.code, status: p.status, isPublic: p.isPublic, category: p.category,
        name: v?.name, currentVersion: p.currentVersion?.version ?? null, hasDraft: p.versions[0] ? p.versions[0].publishedAt === null : false,
        minAmount: v ? str(v.minAmount) : null, maxAmount: v ? str(v.maxAmount) : null, roiPercent: v?.roiPercent?.toString() ?? null, fixedProfit: v ? str(v.fixedProfit) : null,
        durationValue: v?.durationValue ?? null, durationUnit: v?.durationUnit ?? null,
        investors: new Set(mine.map((i) => i.investorId)).size, invested: fromSen(used), capacityUsedPercent: cap > 0n ? Number(((used * 10000n) / cap)) / 100 : 0,
      };
    });
  }

  /** The full schedule for the smallest and largest amounts, so the admin can check it before publishing. */
  async schedulePreview(dto: PlanDto) {
    this.check(dto);
    const terms: PlanTerms = {
      amountFixed: dto.amountFixed, profitMethod: dto.profitMethod, roiPercent: dto.roiPercent, fixedProfit: dto.fixedProfit, profitPeriod: dto.profitPeriod,
      durationValue: dto.durationValue, durationUnit: dto.durationUnit, payoutTiming: dto.payoutTiming, principalRule: dto.principalRule,
    };
    const start = dto.startRule === 'FIXED_DATE' && dto.fixedStartDate ? dto.fixedStartDate.slice(0, 10) : todayMY();
    const one = (amount: string) => {
      const pr = project(toSen(amount), terms, start);
      return { amount, totalProfit: fromSen(pr.totalProfit), totalReturn: fromSen(pr.totalReturn), startDate: pr.startDate, maturityDate: pr.maturityDate, totalDays: pr.totalDays, schedule: pr.schedule.map((r) => ({ number: r.number, dueDate: r.dueDate, profit: fromSen(r.profit), principal: fromSen(r.principal) })) };
    };
    return { minimum: one(dto.minAmount), maximum: one(dto.maxAmount) };
  }

  async copy(planId: string, actor: { id: string; role: Role }, ip?: string, daily?: { opensAt: Date; closesAt: Date; label: string }) {
    await this.mustExist(planId);
    const latest = await this.prisma.planVersion.findFirstOrThrow({ where: { planId }, orderBy: { version: 'desc' } });
    const code = `PLN-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 36 ** 2).toString(36).toUpperCase()}`;
    const src = await this.prisma.plan.findUniqueOrThrow({ where: { id: planId } });
    const { id: _i, planId: _p, createdAt: _c, publishedAt: _pa, version: _v, createdById: _by, name, ...rest } = latest;
    const made = await this.prisma.$transaction(async (tx) => {
      const p = await tx.plan.create({ data: { code, isPublic: src.isPublic, category: src.category, status: 'DRAFT' } });
      const baseName = daily ? name.replace(/ \(copy\)$/, '').replace(/ · \d{4}-\d{2}-\d{2}$/, '') : name;
      await tx.planVersion.create({ data: { ...rest, ...(daily ? { opensAt: daily.opensAt, closesAt: daily.closesAt, name: `${baseName} · ${daily.label}` } : { name: `${name} (copy)` }), planId: p.id, version: 1, createdById: actor.id } });
      await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'PLAN_COPIED', recordType: 'Plan', recordId: p.id, newValue: { from: planId }, ipAddress: ip }, tx);
      return p;
    });
    return this.adminGet(made.id);
  }

  /**
   * Daily plan: copies a plan as a draft that opens at the daily hour (setting plans.dailyHour, default 12:00 noon Malaysia time) on the chosen day and closes at the same hour the next day.
   * Malaysia has no daylight saving (UTC+8), so noon is 04:00 UTC. The admin still reviews and publishes it.
   */
  async dailyCopy(planId: string, day: string | undefined, actor: { id: string; role: Role }, ip?: string) {
    const hourSetting = Number(await this.settings.get('plans.dailyHour'));
    const hour = Number.isInteger(hourSetting) && hourSetting >= 0 && hourSetting <= 23 ? hourSetting : 12;
    const klNow = new Date(Date.now() + 8 * 3_600_000);
    const klToday = klNow.toISOString().slice(0, 10);
    const chosen = day ?? (klNow.getUTCHours() >= hour ? new Date(klNow.getTime() + 86_400_000).toISOString().slice(0, 10) : klToday);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(chosen) || Number.isNaN(Date.parse(`${chosen}T00:00:00Z`))) throw new BadRequestException({ code: 'VALIDATION', field: 'day', message: 'Choose a valid date.' });
    if (chosen < klToday) throw new BadRequestException({ code: 'VALIDATION', field: 'day', message: 'The day cannot be in the past.' });
    const opensAt = new Date(Date.parse(`${chosen}T00:00:00.000Z`) + (hour - 8) * 3_600_000);
    const closesAt = new Date(opensAt.getTime() + 86_400_000);
    return this.copy(planId, actor, ip, { opensAt, closesAt, label: chosen });
  }

  /** A plan with investments, or one that was ever published, can never be deleted. */
  async remove(planId: string, actor: { id: string; role: Role }, ip?: string) {
    const p = await this.mustExist(planId);
    const used = await this.prisma.investment.count({ where: { planVersion: { planId } } });
    if (used > 0 || p.currentVersionId) throw new ConflictException({ code: 'PLAN_IN_USE', message: 'A plan that was published or has investments cannot be deleted. Close it instead.' });
    await this.prisma.$transaction(async (tx) => {
      await tx.planVersion.deleteMany({ where: { planId } });
      await tx.plan.delete({ where: { id: planId } });
      await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'PLAN_DELETED', recordType: 'Plan', recordId: planId, ipAddress: ip }, tx);
    });
    return { ok: true };
  }

  async adminGet(planId: string) {
    const p = await this.prisma.plan.findUnique({ where: { id: planId }, include: { versions: { orderBy: { version: 'desc' } } } });
    if (!p) throw new NotFoundException();
    return {
      id: p.id, code: p.code, status: p.status, isPublic: p.isPublic, category: p.category, currentVersionId: p.currentVersionId,
      versions: p.versions.map((v) => ({ ...versionView(v), totalCapacity: str(v.totalCapacity), allowedCountries: v.allowedCountries, publishedAt: v.publishedAt, locked: v.publishedAt !== null })),
    };
  }

  private async mustExist(planId: string) {
    const p = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!p) throw new NotFoundException();
    return p;
  }

  // ───────── public ─────────
  private openNow(v: PlanVersion, now = new Date()) {
    return (!v.opensAt || v.opensAt <= now) && (!v.closesAt || v.closesAt > now);
  }

  async publicList() {
    const plans = await this.prisma.plan.findMany({ where: { status: 'ACTIVE', isPublic: true, currentVersionId: { not: null } }, include: { currentVersion: true }, orderBy: { createdAt: 'asc' } });
    const remaining = await this.remainingCapacity(plans.map((p) => ({ id: p.id, capacity: p.currentVersion?.totalCapacity })));
    return plans
      .filter((p) => p.currentVersion && this.openNow(p.currentVersion))
      .map((p) => this.card(p.id, p.code, p.currentVersion!, remaining.get(p.id)));
  }

  /** Visible plan, or 404 (plans that are drafts, paused, closed or private never show). */
  async publicGet(planId: string) {
    const p = await this.prisma.plan.findFirst({ where: { id: planId, status: 'ACTIVE', isPublic: true }, include: { currentVersion: true } });
    if (!p?.currentVersion || !this.openNow(p.currentVersion)) throw new NotFoundException();
    const remaining = await this.remainingCapacity([{ id: p.id, capacity: p.currentVersion.totalCapacity }]);
    return { ...this.card(p.id, p.code, p.currentVersion, remaining.get(p.id)), ...versionView(p.currentVersion) };
  }

  /** Room left in each plan: capacity minus everything investors hold or have requested. */
  private async remainingCapacity(plans: { id: string; capacity?: { toString(): string } | null }[]) {
    const out = new Map<string, string>();
    if (!plans.length) return out;
    const held = await this.prisma.investment.findMany({ where: { planVersion: { planId: { in: plans.map((p) => p.id) } }, status: { in: ['PENDING', 'PAYMENT_PENDING', 'UNDER_REVIEW', 'ACTIVE', 'MATURED', 'RETURN_PROCESSING'] } }, select: { amount: true, planVersion: { select: { planId: true } } } });
    for (const p of plans) {
      const used = held.filter((h) => h.planVersion.planId === p.id).reduce((s, h) => s + toSen(h.amount.toString()), 0n);
      const left = p.capacity ? toSen(p.capacity.toString()) - used : 0n;
      out.set(p.id, fromSen(left < 0n ? 0n : left));
    }
    return out;
  }

  private card(id: string, code: string, v: PlanVersion, remaining?: string) {
    const min = toSen(v.minAmount.toString());
    const p = project(min, termsOf(v), todayMY());
    return {
      id, code, name: v.name, description: v.description,
      minAmount: str(v.minAmount), maxAmount: str(v.maxAmount), amountFixed: v.amountFixed,
      durationValue: v.durationValue, durationUnit: v.durationUnit,
      exampleProfit: fromSen(p.totalProfit), exampleTotal: fromSen(p.totalReturn),
      roiPercent: v.roiPercent == null ? null : v.roiPercent.toString(),
      profitMethod: v.profitMethod, profitPeriod: v.profitPeriod, payoutTiming: v.payoutTiming, principalRule: v.principalRule,
      imageUrl: v.imageKey ? this.storage.signedUrl(v.imageKey, 3600) : null, remainingCapacity: remaining ?? null, riskNotice: 'Returns are projected, not guaranteed. You can lose money.',
    };
  }

  /** The same math that is saved when the investor confirms, so the preview and the result always match. */
  async preview(planId: string, dto: PreviewDto) {
    const p = await this.prisma.plan.findFirst({ where: { id: planId, status: 'ACTIVE', isPublic: true }, include: { currentVersion: true } });
    if (!p?.currentVersion || !this.openNow(p.currentVersion)) throw new NotFoundException();
    return this.projectionFor(p.currentVersion, toSen(dto.amount), dto.startDate);
  }

  projectionFor(v: PlanVersion, amount: Sen, startDate?: string) {
    const min = toSen(v.minAmount.toString());
    const max = toSen(v.maxAmount.toString());
    if (amount < min || amount > max) {
      throw new UnprocessableEntityException({ code: 'AMOUNT_OUT_OF_RANGE', message: `Enter an amount between RM ${fromSen(min)} and RM ${fromSen(max)}.` });
    }
    if (v.amountStep) {
      const step = toSen(v.amountStep.toString());
      if ((amount - min) % step !== 0n) {
        throw new UnprocessableEntityException({ code: 'AMOUNT_STEP', message: `Amount must go up in steps of RM ${fromSen(step)}.` });
      }
    }
    const start = v.startRule === 'FIXED_DATE' && v.fixedStartDate ? v.fixedStartDate.toISOString().slice(0, 10) : (startDate ?? todayMY());
    const pr = project(amount, termsOf(v), start);
    return {
      amount: fromSen(amount), totalProfit: fromSen(pr.totalProfit), totalReturn: fromSen(pr.totalReturn),
      startDate: pr.startDate, maturityDate: pr.maturityDate, totalDays: pr.totalDays,
      startsOn: v.startRule === 'ON_APPROVAL' ? 'After we approve your investment' : v.startRule === 'ON_PAYMENT_VERIFICATION' ? 'After we verify your payment' : 'On the fixed start date',
      schedule: pr.schedule.map((r) => ({ number: r.number, dueDate: r.dueDate, profit: fromSen(r.profit), principal: fromSen(r.principal) })),
    };
  }
}
