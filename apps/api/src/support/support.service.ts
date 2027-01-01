import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { fromSen, toSen, todayMY } from '@datainvest/shared';
import type { Role } from '../generated/prisma/enums';
import { rm } from '../common/money';
import { AuditService } from '../common/services/audit.service';
import { ReferenceService } from '../common/services/reference.service';
import { SETTING_DEFAULTS, SettingsService, type SettingKey } from '../common/services/settings.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CommissionService } from '../agent/commission.service';
import { PortfolioService } from '../portfolio/portfolio.service';
import { PrismaService } from '../prisma/prisma.service';
import { Logger } from '@nestjs/common';

type Actor = { id: string; role: Role };

/** Settings the Super Admin may change from the screen. The money-mode, shares, commission and network switches have their own guarded routes. */
export const EDITABLE: SettingKey[] = [
  'money.withdrawalMin', 'money.withdrawalMax', 'money.withdrawalFee', 'money.withdrawalProcessingText', 'money.unpaidExpiryHours',
  'plans.dailyHour', 'investments.coolingOffDays', 'support.complaintDays', 'system.maintenanceNotice',
  'company.name', 'company.address', 'company.phone', 'company.email', 'company.officeHours', 'company.mapLink', 'company.registrationNumber', 'company.licenceDetails', 'company.mission',
  'business.activity', 'business.type', 'business.website', 'business.location', 'business.useOfFunds', 'business.howProfitIsMade', 'business.risks',
  'messages.emailFooter', 'messages.otpSubject', 'security.otpMinutes', 'security.otpMaxTries', 'system.minAppVersion',
  'security.sessionDays', 'security.loginMaxTries', 'security.lockMinutes',
];

@Injectable()
export class SupportService {
  private readonly log = new Logger('Support');
  constructor(
    private readonly prisma: PrismaService, private readonly refs: ReferenceService, private readonly audit: AuditService, private readonly notes: NotificationsService,
    private readonly settings: SettingsService, private readonly ledger: LedgerService, private readonly portfolio: PortfolioService, private readonly commissions: CommissionService,
  ) {}

  // ───────── tickets and complaints ─────────
  private view(t: { id: string; reference: string; subject: string; category: string; status: string; dueBy: Date | null; createdAt: Date; updatedAt: Date }) {
    return { id: t.id, reference: t.reference, subject: t.subject, category: t.category, status: t.status, dueBy: t.dueBy, overdue: !!t.dueBy && t.status !== 'CLOSED' && t.dueBy < new Date(), createdAt: t.createdAt, updatedAt: t.updatedAt };
  }

  async open(userId: string, d: { subject: string; message: string; category: 'SUPPORT' | 'COMPLAINT' | 'PAYMENT'; relatedType?: string; relatedId?: string }) {
    const days = await this.settings.get('support.complaintDays');
    const t = await this.prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.create({
        data: { reference: await this.refs.next('TKT', tx), userId, subject: d.subject, category: d.category, dueBy: d.category === 'COMPLAINT' ? new Date(Date.now() + days * 86_400_000) : null, relatedType: d.relatedType, relatedId: d.relatedId },
      });
      await tx.ticketMessage.create({ data: { ticketId: ticket.id, authorId: userId, fromAdmin: false, message: d.message } });
      await this.audit.log({ actorId: userId, action: d.category === 'COMPLAINT' ? 'COMPLAINT_OPENED' : 'TICKET_OPENED', recordType: 'SupportTicket', recordId: ticket.id }, tx);
      return ticket;
    });
    // Tell the person who wrote, and tell every Super Admin (portal, email and phone push).
    const who = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, role: true, investor: { select: { fullName: true } }, agent: { select: { fullName: true } } } });
    const name = who?.investor?.fullName ?? who?.agent?.fullName ?? who?.email ?? 'there';
    const payment = d.category === 'PAYMENT';
    const kind = d.category === 'COMPLAINT' ? 'complaint' : 'request';
    const reply = payment
      ? `Hello ${name}, we have your request ${t.reference}. An admin will message you shortly with the account details to pay into. Please wait for that message before you send any money.`
      : `Hello ${name}, your ${kind} ${t.reference} has been received and is in the queue. Our company will contact you as soon as possible.`;
    try {
      await this.notes.notify({ userId, type: 'SUPPORT', title: payment ? `Your payment request ${t.reference} is received` : `Your ${kind} ${t.reference} is in the queue`, message: reply, link: '/support', push: true });
      const admins = await this.prisma.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } });
      for (const u of admins) await this.notes.notify({ userId: u.id, type: 'SUPPORT', title: payment ? `Payment details wanted: ${name}` : `New ${kind} ${t.reference}`, message: `${name} (${who?.email ?? ''}, ${who?.role ?? ''}) ${payment ? 'wants to invest and needs your account details' : 'wrote'}: ${d.subject}. Please open it in the admin portal and reply.`, link: '/admin/support', push: true });
    } catch { /* a notification problem must never lose the complaint itself */ }
    return { ...this.view(t), message: reply };
  }

  /** The Super Admin starts a private conversation with one investor or agent (for example to send the account to pay into). Only that person can read it. */
  async adminStart(a: Actor, d: { userId: string; subject: string; message: string }, ip?: string) {
    const target = await this.prisma.user.findFirst({ where: { OR: [{ id: d.userId }, { investor: { id: d.userId } }], role: { in: ['INVESTOR', 'AGENT'] } }, select: { id: true } });
    if (!target) throw new NotFoundException({ code: 'NOT_FOUND', message: 'That person was not found.' });
    const t = await this.prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.create({ data: { reference: await this.refs.next('TKT', tx), userId: target.id, subject: d.subject, category: 'MESSAGE', status: 'ANSWERED' } });
      await tx.ticketMessage.create({ data: { ticketId: ticket.id, authorId: a.id, fromAdmin: true, message: d.message } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'ADMIN_MESSAGE_SENT', recordType: 'SupportTicket', recordId: ticket.id, ipAddress: ip }, tx);
      await this.notes.notify({ userId: target.id, type: 'SUPPORT', title: `New message: ${d.subject}`, message: d.message.slice(0, 200), link: '/support', push: true }, tx);
      return ticket;
    });
    return this.view(t);
  }

  async mine(userId: string) { return (await this.prisma.supportTicket.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' }, take: 100 })).map((t) => this.view(t)); }

  async thread(ticketId: string, userId: string | null) {
    const t = await this.prisma.supportTicket.findFirst({ where: { id: ticketId, ...(userId ? { userId } : {}) }, include: { messages: { orderBy: { createdAt: 'asc' } }, user: { select: { email: true, role: true } } } });
    if (!t) throw new NotFoundException();
    return { ...this.view(t), from: userId ? undefined : { email: t.user.email, role: t.user.role }, messages: t.messages.map((m) => ({ id: m.id, fromAdmin: m.fromAdmin, message: m.message, createdAt: m.createdAt })) };
  }

  async reply(ticketId: string, author: Actor, message: string, asAdmin: boolean) {
    const t = await this.prisma.supportTicket.findFirst({ where: { id: ticketId, ...(asAdmin ? {} : { userId: author.id }) } });
    if (!t) throw new NotFoundException();
    if (t.status === 'CLOSED') throw new ConflictException({ code: 'CLOSED', message: 'This conversation is closed. Please open a new request.' });
    await this.prisma.$transaction(async (tx) => {
      await tx.ticketMessage.create({ data: { ticketId, authorId: author.id, fromAdmin: asAdmin, message } });
      await tx.supportTicket.update({ where: { id: ticketId }, data: { status: asAdmin ? 'ANSWERED' : 'OPEN' } });
      if (asAdmin) {
        await this.audit.log({ actorId: author.id, actorRole: author.role, action: 'TICKET_ANSWERED', recordType: 'SupportTicket', recordId: ticketId }, tx);
        await this.notes.notify({ userId: t.userId, type: 'SUPPORT', title: `Reply to ${t.reference}`, message: message.slice(0, 200), link: '/support', push: true }, tx);
      } else {
        // The person answered back: every Super Admin is told, so nothing waits unseen.
        const admins = await tx.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } });
        for (const u of admins) await this.notes.notify({ userId: u.id, type: 'SUPPORT', title: `New reply on ${t.reference}`, message: message.slice(0, 200), link: '/admin/support', push: true }, tx);
      }
    });
    return { ok: true };
  }

  async close(ticketId: string, a: Actor) {
    const r = await this.prisma.supportTicket.updateMany({ where: { id: ticketId, status: { not: 'CLOSED' } }, data: { status: 'CLOSED' } });
    if (r.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This is already closed.' });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'TICKET_CLOSED', recordType: 'SupportTicket', recordId: ticketId });
    return { ok: true };
  }

  async adminList(status?: string, category?: string) {
    const rows = await this.prisma.supportTicket.findMany({
      where: { ...(status ? { status: status as never } : { status: { not: 'CLOSED' } }), ...(category ? { category } : {}) }, orderBy: [{ dueBy: { sort: 'asc', nulls: 'last' } }, { updatedAt: 'desc' }], take: 300,
      include: { user: { select: { email: true } } },
    });
    return rows.map((t) => ({ ...this.view(t), email: t.user.email }));
  }

  // ───────── monthly business report ─────────
  async saveReport(month: string, d: { title: string; summary: string }, a: Actor) {
    const existing = await this.prisma.monthlyReport.findUnique({ where: { month } });
    if (existing?.publishedAt) throw new ConflictException({ code: 'PUBLISHED', message: 'A published report cannot be changed.' });
    const figures = await this.figures(month);
    const r = existing
      ? await this.prisma.monthlyReport.update({ where: { month }, data: { title: d.title, summary: d.summary, figures } })
      : await this.prisma.monthlyReport.create({ data: { month, title: d.title, summary: d.summary, figures, createdById: a.id } });
    return { id: r.id, month, figures };
  }

  /** Real figures from the books, so the report cannot say something different from the ledger. */
  async figures(month: string) {
    const from = new Date(`${month}-01T00:00:00+08:00`);
    const to = new Date(from); to.setMonth(to.getMonth() + 1);
    const [deps, wd, profit, loss, paid, activeInv, investors] = await Promise.all([
      this.prisma.deposit.aggregate({ _sum: { amount: true }, where: { status: 'APPROVED', updatedAt: { gte: from, lt: to } } }),
      this.prisma.withdrawal.aggregate({ _sum: { amount: true }, where: { status: 'PAID', updatedAt: { gte: from, lt: to } } }),
      this.prisma.profitReceipt.aggregate({ _sum: { amount: true }, where: { receivedOn: { gte: from, lt: to } } }),
      this.prisma.investmentLoss.aggregate({ _sum: { amount: true }, where: { lossDate: { gte: from, lt: to } } }),
      this.prisma.returnSchedule.aggregate({ _sum: { profit: true }, where: { status: 'PAID', paidAt: { gte: from, lt: to } } }),
      this.prisma.investment.count({ where: { status: { in: ['ACTIVE', 'MATURED', 'RETURN_PROCESSING'] } } }),
      this.prisma.investor.count(),
    ]);
    return { deposits: rm(deps._sum.amount ?? 0), withdrawalsPaid: rm(wd._sum.amount ?? 0), realProfitReceived: rm(profit._sum.amount ?? 0), returnsPaidToInvestors: rm(paid._sum.profit ?? 0), lossesRecorded: rm(loss._sum.amount ?? 0), activeInvestments: activeInv, investors };
  }

  async publishReport(month: string, a: Actor, ip?: string) {
    const r = await this.prisma.monthlyReport.findUnique({ where: { month } });
    if (!r) throw new NotFoundException();
    if (r.publishedAt) throw new ConflictException({ code: 'PUBLISHED', message: 'Already published.' });
    await this.prisma.monthlyReport.update({ where: { month }, data: { publishedAt: new Date(), figures: await this.figures(month) } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'REPORT_PUBLISHED', recordType: 'MonthlyReport', recordId: r.id, newValue: { month }, ipAddress: ip });
    const users = await this.prisma.user.findMany({ where: { role: 'INVESTOR', status: { not: 'CLOSED' } }, select: { id: true } });
    await this.prisma.notification.createMany({ data: users.map((u) => ({ userId: u.id, type: 'ANNOUNCEMENT' as const, title: r.title, message: 'Your monthly business report is ready.', link: '/investor/reports' })) });
    return { ok: true, notified: users.length };
  }
  async reports(onlyPublished: boolean) {
    const rows = await this.prisma.monthlyReport.findMany({ where: onlyPublished ? { publishedAt: { not: null } } : {}, orderBy: { month: 'desc' }, take: 60 });
    return rows.map((r) => ({ id: r.id, month: r.month, title: r.title, summary: r.summary, figures: r.figures, publishedAt: r.publishedAt }));
  }

  // ───────── cooling-off ─────────
  /** An investor can cancel within a few days of activation, if nothing has been paid on it and the cash is still in the investor bank account. */
  async coolingOff(userId: string, investmentId: string) {
    const days = await this.settings.get('investments.coolingOffDays');
    if (days <= 0) throw new UnprocessableEntityException({ code: 'NOT_AVAILABLE', message: 'Cancelling after activation is not available.' });
    return this.prisma.$transaction(async (tx) => {
      const i = await tx.investment.findFirst({ where: { id: investmentId, investor: { userId } }, include: { returns: true, losses: true } });
      if (!i) throw new NotFoundException();
      if (i.status !== 'ACTIVE') throw new ConflictException({ code: 'WRONG_STATE', message: 'Only a running investment can be cancelled.' });
      const hist = await tx.statusHistory.findFirst({ where: { entityType: 'INVESTMENT', entityId: i.id, toStatus: 'ACTIVE' }, orderBy: { createdAt: 'desc' } });
      const since = hist?.createdAt ?? i.createdAt;
      if (Date.now() - since.getTime() > days * 86_400_000) throw new UnprocessableEntityException({ code: 'COOLING_OFF_ENDED', message: `The ${days}-day cancel period has ended.` });
      if (i.returns.some((r) => r.status === 'PAID') || i.losses.length > 0) throw new UnprocessableEntityException({ code: 'NOT_AVAILABLE', message: 'This investment already has a payment or a recorded loss, so it cannot be cancelled.' });
      const amount = toSen(i.amount.toString());
      const bank = await this.ledger.balance({ type: 'INVESTOR_MONEY_BANK' });
      const wallets = (await this.sumType(tx, 'INVESTOR_AVAILABLE')) + (await this.sumType(tx, 'INVESTOR_RESERVED'));
      if (bank < wallets + amount) throw new UnprocessableEntityException({ code: 'MONEY_IN_BUSINESS', message: 'This money has already been sent to the business, so it cannot be cancelled here. Please contact support.' });
      await tx.investment.update({ where: { id: i.id }, data: { status: 'CANCELLED' } });
      await tx.statusHistory.create({ data: { entityType: 'INVESTMENT', entityId: i.id, fromStatus: 'ACTIVE', toStatus: 'CANCELLED', actorId: userId, reason: 'Cancelled in the cooling-off period' } });
      await this.ledger.post({ type: 'RELEASE', idempotencyKey: `cooling-off:${i.id}`, description: `Cooling-off cancel ${i.reference}`, linkedType: 'INVESTMENT', linkedId: i.id, createdById: userId, moves: [{ from: { type: 'INVESTOR_INVESTED', userId }, to: { type: 'INVESTOR_AVAILABLE', userId }, amount }] }, tx);
      // An agent's commission on a cancelled investment is cancelled with it.
      await this.commissions.reverseForInvestment(tx, i.id, 'Investment cancelled in cooling-off', { id: userId, role: 'INVESTOR' });
      await this.audit.log({ actorId: userId, actorRole: 'INVESTOR', action: 'INVESTMENT_COOLING_OFF', recordType: 'Investment', recordId: i.id }, tx);
      await this.notes.notify({ userId, type: 'INVESTMENT', title: 'Investment cancelled', message: `${i.reference} was cancelled. RM ${fromSen(amount)} is back in your wallet.`, link: '/investor/wallet' }, tx);
      return { ok: true };
    }, { timeout: 30_000 });
  }
  private async sumType(tx: { $queryRaw: PrismaService['$queryRaw'] }, type: string) {
    const r = await tx.$queryRaw<{ s: string }[]>`SELECT COALESCE(SUM(balance),0)::text s FROM "LedgerAccount" WHERE type = ${type}::"LedgerAccountType"`;
    return toSen(r[0]!.s);
  }

  // ───────── books check (every night) ─────────
  async reconcile() {
    const sum = async (t: string) => this.sumType(this.prisma, t);
    const [bank, capital, avail, reserved, invested, pool, shareMoney] = await Promise.all(['INVESTOR_MONEY_BANK', 'CAPITAL_IN_BUSINESS', 'INVESTOR_AVAILABLE', 'INVESTOR_RESERVED', 'INVESTOR_INVESTED', 'RETURN_POOL', 'SHARE_MONEY'].map(sum));
    const cash = bank! + capital!; const owed = avail! + reserved! + invested! + pool!;
    const negatives = await this.prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int n FROM "LedgerAccount" WHERE balance < 0 AND type <> 'EXTERNAL'::"LedgerAccountType"`;
    const drift = await this.prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int n FROM "LedgerAccount" a WHERE a.balance <> COALESCE((SELECT SUM(CASE WHEN l.direction = 'CREDIT' THEN l.amount ELSE -l.amount END) FROM "LedgerLine" l WHERE l."accountId" = a.id), 0) AND a.type <> 'EXTERNAL'::"LedgerAccountType"`;
    const unbalanced = await this.prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int n FROM (SELECT "journalId" FROM "LedgerLine" GROUP BY "journalId" HAVING SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END) <> 0) x`;
    const problems: string[] = [];
    if (cash !== owed) problems.push(`Cash (${fromSen(cash)}) does not equal what investors are owed (${fromSen(owed)}).`);
    if (negatives[0]!.n > 0) problems.push(`${negatives[0]!.n} account(s) have a negative balance.`);
    if (drift[0]!.n > 0) problems.push(`${drift[0]!.n} account balance(s) differ from the sum of their ledger lines.`);
    if (unbalanced[0]!.n > 0) problems.push(`${unbalanced[0]!.n} journal(s) do not balance.`);
    const details = { cash: fromSen(cash), owedToInvestors: fromSen(owed), wallets: fromSen(avail! + reserved!), invested: fromSen(invested!), returnPool: fromSen(pool!), shareMoney: fromSen(shareMoney!), problems, date: todayMY() };
    const run = await this.prisma.reconciliationRun.create({ data: { ok: problems.length === 0, details } });
    if (problems.length) {
      const admins = await this.prisma.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } });
      for (const u of admins) await this.notes.notify({ userId: u.id, type: 'SECURITY', title: 'Books check failed', message: problems.join(' '), link: '/admin/settings' });
      this.log.error(`Reconciliation FAILED: ${problems.join(' | ')}`);
    }
    return { id: run.id, ok: run.ok, ...details };
  }
  async reconciliations() { return (await this.prisma.reconciliationRun.findMany({ orderBy: { ranAt: 'desc' }, take: 30 })).map((r) => ({ id: r.id, ranAt: r.ranAt, ok: r.ok, details: r.details })); }

  @Cron('30 0 * * *', { timeZone: 'Asia/Kuala_Lumpur' })
  async nightly() { if (process.env.NODE_ENV === 'test') return; await this.reconcile(); await this.expireUnpaid(); }
  /** Nothing to do yet: unpaid investments expire in InvestmentsService. */
  private async expireUnpaid() { return; }

  // ───────── settings screen ─────────
  async allSettings() {
    const out: Record<string, unknown> = {};
    for (const k of EDITABLE) out[k] = await this.settings.get(k);
    return { editable: EDITABLE, values: out };
  }
  async changeSetting(key: string, value: unknown, reason: string, a: Actor, ip?: string) {
    if (!EDITABLE.includes(key as SettingKey)) throw new BadRequestException({ code: 'NOT_EDITABLE', message: 'This setting cannot be changed here.' });
    if (!reason || reason.trim().length < 5) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'reason', message: 'Please write why you are changing this.' });
    const def = SETTING_DEFAULTS[key as SettingKey];
    if (key === 'plans.dailyHour' && (!Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > 23)) throw new BadRequestException({ code: 'VALIDATION', field: 'value', message: 'Enter an hour from 0 to 23 (Malaysia time). 12 means 12:00 noon.' });
    let v: string | number = value as string | number;
    if (typeof def === 'number') { v = Number(value); if (!Number.isFinite(v) || v < 0 || v > 100_000) throw new BadRequestException({ code: 'VALIDATION', field: 'value', message: 'Enter a number.' }); }
    else if (key.startsWith('money.withdrawal') && key !== 'money.withdrawalProcessingText') { if (!/^\d{1,9}(\.\d{1,2})?$/.test(String(value))) throw new BadRequestException({ code: 'VALIDATION', field: 'value', message: 'Enter an amount like 100.00.' }); v = String(value); }
    else { v = String(value).slice(0, 500); }
    const old = await this.settings.get(key as SettingKey);
    await this.settings.set(key as SettingKey, v);
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'SETTING_CHANGED', recordType: 'Setting', recordId: key, oldValue: { value: old as never }, newValue: { value: v }, reason, ipAddress: ip });
    return { ok: true };
  }

  // ───────── personal data (PDPA) ─────────
  async exportMine(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { investor: true, agent: true, consents: { include: { document: { select: { type: true, version: true } } } } } });
    const inv = u.investor ? await this.portfolio.forInvestor(u.investor.id) : null;
    const [tickets, notifs, logins, deposits, withdrawals] = await Promise.all([
      this.prisma.supportTicket.findMany({ where: { userId }, include: { messages: true } }),
      this.prisma.notification.findMany({ where: { userId }, take: 500, orderBy: { createdAt: 'desc' } }),
      this.prisma.auditLog.findMany({ where: { actorId: userId, action: { startsWith: 'AUTH_' } }, take: 200, orderBy: { createdAt: 'desc' } }),
      u.investor ? this.prisma.deposit.findMany({ where: { investorId: u.investor.id }, select: { reference: true, amount: true, status: true, createdAt: true } }) : [],
      u.investor ? this.prisma.withdrawal.findMany({ where: { investorId: u.investor.id }, select: { reference: true, amount: true, status: true, createdAt: true } }) : [],
    ]);
    return {
      exportedAt: new Date().toISOString(),
      account: { email: u.email, phone: u.phone, role: u.role, status: u.status, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt },
      profile: u.investor ? { fullName: u.investor.fullName, country: u.investor.country, kycStatus: u.investor.kycStatus } : u.agent ? { fullName: u.agent.fullName, country: u.agent.country, businessName: u.agent.businessName } : null,
      consents: u.consents.map((c) => ({ document: c.document.type, version: c.document.version, acceptedAt: c.acceptedAt })),
      investments: inv?.investments ?? [], deposits, withdrawals, tickets, notifications: notifs.map((n) => ({ title: n.title, message: n.message, createdAt: n.createdAt })), signIns: logins.map((l) => ({ action: l.action, at: l.createdAt, ip: l.ipAddress })),
      note: 'Financial records are kept for the period the law requires. Your ID documents are stored encrypted and are not included here.',
    };
  }

  async requestClosure(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { investor: true } });
    if (u.investor) {
      const [a, r, liveInv, openWd] = await Promise.all([
        this.ledger.balance({ type: 'INVESTOR_AVAILABLE', userId }), this.ledger.balance({ type: 'INVESTOR_RESERVED', userId }),
        this.prisma.investment.count({ where: { investorId: u.investor.id, status: { in: ['PENDING', 'PAYMENT_PENDING', 'UNDER_REVIEW', 'ACTIVE', 'MATURED', 'RETURN_PROCESSING'] } } }),
        this.prisma.withdrawal.count({ where: { investorId: u.investor.id, status: { in: ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] } } }),
      ]);
      if (a + r > 0n || liveInv > 0 || openWd > 0) throw new UnprocessableEntityException({ code: 'NOT_EMPTY', message: 'Before closing, withdraw your wallet balance and wait for running investments and requests to finish.' });
    }
    await this.prisma.user.update({ where: { id: userId }, data: { closureRequestedAt: new Date() } });
    await this.audit.log({ actorId: userId, actorRole: u.role, action: 'CLOSURE_REQUESTED', recordType: 'User', recordId: userId });
    return { ok: true, message: 'We received your request. An admin will close your account and remove your personal details. Financial records are kept as the law requires.' };
  }
  async closureQueue() { return (await this.prisma.user.findMany({ where: { closureRequestedAt: { not: null }, status: { not: 'CLOSED' } }, select: { id: true, email: true, role: true, closureRequestedAt: true } })); }

  /** Closes the account, signs out every device and removes personal details. Ledger and audit rows stay, but no longer point to a name. */
  async completeClosure(userId: string, a: Actor, ip?: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!u || !u.closureRequestedAt) throw new NotFoundException();
    await this.prisma.$transaction(async (tx) => {
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.user.update({ where: { id: userId }, data: { status: 'CLOSED', email: `closed-${userId}@deleted.invalid`, phone: `+000${userId.replace(/\D/g, '').slice(0, 12).padEnd(12, '0')}`, totpSecretEnc: null, totpEnabledAt: null } });
      await tx.investor.updateMany({ where: { userId }, data: { fullName: 'Closed account', address: null } });
      await tx.agent.updateMany({ where: { userId }, data: { fullName: 'Closed account', businessName: null, ssmNumber: null, businessAddress: null, experienceNote: null } });
      await tx.deviceToken.deleteMany({ where: { userId } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'ACCOUNT_CLOSED_ANONYMISED', recordType: 'User', recordId: userId, ipAddress: ip }, tx);
    });
    return { ok: true };
  }
}
