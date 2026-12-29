import { BadRequestException, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { fromSen, toSen } from '@datainvest/shared';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealMoneyService } from '../common/services/real-money.service';
import { rm } from '../common/money';

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : '');
const num = (d: { toString(): string } | null | undefined) => (d ? d.toString() : '0.00');
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
/** Malaysia is UTC+8 with no daylight saving: the start of today there, as a UTC instant. */
function startOfTodayMY(now = new Date()) { const my = new Date(now.getTime() + 8 * 3_600_000); return new Date(Date.UTC(my.getUTCFullYear(), my.getUTCMonth(), my.getUTCDate()) - 8 * 3_600_000); }

export interface Report { name: string; title: string; totals: Record<string, string | number>; columns: string[]; rows: (string | number)[][]; }
export const REPORT_NAMES = ['daily', 'summary', 'investors', 'agents', 'plans', 'maturity', 'obligations', 'deposits', 'withdrawals', 'balance-check', 'audit'] as const;
export interface ReportQuery { from?: string; to?: string; planId?: string; agentId?: string; status?: string }

/** Admin home, approvals queue, menu counters and the reports page (PDF 8.4 and the Reports table). */
@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly realMoney: RealMoneyService) {}

  private async gap() {
    const open = await this.prisma.returnSchedule.findMany({ where: { status: { in: ['DUE', 'ON_HOLD', 'REALIZED', 'APPROVED'] } }, select: { id: true, profit: true } });
    if (!open.length) return 0n;
    const alloc = await this.prisma.profitAllocation.groupBy({ by: ['returnId'], where: { returnId: { in: open.map((o) => o.id) } }, _sum: { amount: true } });
    const m = new Map(alloc.map((a) => [a.returnId, toSen((a._sum.amount ?? 0).toString())]));
    let gap = 0n;
    for (const o of open) { const need = toSen(o.profit.toString()) - (m.get(o.id) ?? 0n); if (need > 0n) gap += need; }
    return gap;
  }

  async dashboard(from?: string, to?: string) {
    const today = startOfTodayMY();
    const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    const rangeFrom = from ? new Date(from) : addDays(today, -180);
    const rangeTo = to ? addDays(new Date(to), 1) : addDays(today, 1);
    const [investors, newInv, active, depToday, wdToday, due7, pool, gap, rmStatus, deps, wds, byPlan, docsSoon, recon] = await Promise.all([
      this.prisma.investor.count(), this.prisma.investor.count({ where: { createdAt: { gte: monthStart } } }),
      this.prisma.investment.aggregate({ where: { status: 'ACTIVE' }, _sum: { amount: true } }),
      this.prisma.deposit.aggregate({ where: { status: 'APPROVED', decidedAt: { gte: today } }, _sum: { amount: true }, _count: true }),
      this.prisma.withdrawal.aggregate({ where: { createdAt: { gte: today }, status: { notIn: ['CANCELLED', 'REJECTED'] } }, _sum: { amount: true }, _count: true }),
      this.prisma.returnSchedule.aggregate({ where: { status: { in: ['SCHEDULED', 'DUE'] }, dueDate: { lte: addDays(today, 7) }, investment: { status: { in: ['ACTIVE', 'MATURED', 'RETURN_PROCESSING'] } } }, _sum: { profit: true }, _count: true }),
      this.ledger.balance({ type: 'RETURN_POOL' }), this.gap(), this.realMoney.status(),
      this.prisma.deposit.findMany({ where: { status: 'APPROVED', decidedAt: { gte: rangeFrom, lt: rangeTo } }, select: { amount: true, decidedAt: true } }),
      this.prisma.withdrawal.findMany({ where: { status: 'PAID', createdAt: { gte: rangeFrom, lt: rangeTo } }, select: { amount: true, createdAt: true } }),
      this.prisma.investment.groupBy({ by: ['planVersionId'], where: { status: { in: ['ACTIVE', 'MATURED', 'RETURN_PROCESSING', 'COMPLETED'] } }, _sum: { amount: true }, _count: true }),
      this.prisma.complianceDocument.count({ where: { status: 'APPROVED', expiresOn: { lte: addDays(today, 30), gte: today } } }),
      this.prisma.reconciliationRun.findFirst({ orderBy: { ranAt: 'desc' } }),
    ]);
    const months = new Map<string, { month: string; deposits: bigint; withdrawals: bigint }>();
    const slot = (d: Date) => { const k = d.toISOString().slice(0, 7); if (!months.has(k)) months.set(k, { month: k, deposits: 0n, withdrawals: 0n }); return months.get(k)!; };
    for (const d of deps) if (d.decidedAt) slot(d.decidedAt).deposits += toSen(d.amount.toString());
    for (const w of wds) slot(w.createdAt).withdrawals += toSen(w.amount.toString());
    const versions = await this.prisma.planVersion.findMany({ where: { id: { in: byPlan.map((b) => b.planVersionId) } }, select: { id: true, name: true, planId: true } });
    const planTotals = new Map<string, { name: string; investments: number; amount: bigint }>();
    for (const b of byPlan) {
      const v = versions.find((x) => x.id === b.planVersionId); if (!v) continue;
      const cur = planTotals.get(v.planId) ?? { name: v.name, investments: 0, amount: 0n };
      cur.investments += b._count; cur.amount += toSen((b._sum.amount ?? 0).toString()); cur.name = v.name; planTotals.set(v.planId, cur);
    }
    const reconBad = recon ? !recon.ok : false;
    const alerts: { level: 'warn' | 'bad' | 'info'; text: string; link?: string }[] = [];
    if (gap > 0n) alerts.push({ level: 'bad', text: `Funding gap: RM ${fromSen(gap)} of due returns has no recorded real profit behind it.`, link: '/admin/profit' });
    if (reconBad) alerts.push({ level: 'bad', text: 'The last nightly books check found a difference. Check the Reports page.', link: '/admin/reports' });
    if (docsSoon > 0) alerts.push({ level: 'warn', text: `${docsSoon} legal document(s) end within 30 days.`, link: '/admin/compliance' });
    if (rmStatus.missing.length) alerts.push({ level: 'warn', text: `${rmStatus.missing.length} required legal document(s) are not approved yet.`, link: '/admin/compliance' });
    if (!rmStatus.switchedOn) alerts.push({ level: 'info', text: 'Real-money mode is OFF. No real deposits, investments or withdrawals are accepted.' });
    return {
      cards: {
        totalInvestors: investors, newThisMonth: newInv, activePrincipal: rm(active._sum.amount ?? 0), depositsToday: { count: depToday._count, amount: rm(depToday._sum.amount ?? 0) },
        withdrawalsToday: { count: wdToday._count, amount: rm(wdToday._sum.amount ?? 0) }, returnsDueIn7Days: { count: due7._count, amount: rm(due7._sum.profit ?? 0) },
        profitAvailable: fromSen(pool), fundingGap: fromSen(gap),
      },
      charts: {
        monthly: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).map((m) => ({ month: m.month, deposits: fromSen(m.deposits), withdrawals: fromSen(m.withdrawals) })),
        byPlan: [...planTotals.values()].map((p) => ({ plan: p.name, investments: p.investments, amount: fromSen(p.amount) })),
      },
      alerts, realMoney: { switchedOn: rmStatus.switchedOn, open: rmStatus.open, testMode: rmStatus.testMode },
    };
  }

  /** One list of everything waiting for the admin, oldest first. */
  async approvals(type?: string) {
    const now = Date.now();
    const wait = (d: Date) => Math.max(0, Math.round((now - d.getTime()) / 60_000));
    const out: { type: string; id: string; reference: string; user: string; amount: string | null; submittedAt: Date; waitingMinutes: number; link: string }[] = [];
    const want = (t: string) => !type || type === t;
    if (want('DEPOSIT')) for (const d of await this.prisma.deposit.findMany({ where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } }, include: { investor: { select: { fullName: true } } }, take: 200 })) out.push({ type: 'DEPOSIT', id: d.id, reference: d.reference, user: d.investor.fullName, amount: rm(d.amount), submittedAt: d.createdAt, waitingMinutes: wait(d.createdAt), link: '/admin/deposits' });
    if (want('WITHDRAWAL')) for (const w of await this.prisma.withdrawal.findMany({ where: { status: { in: ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] } }, include: { investor: { select: { fullName: true } } }, take: 200 })) out.push({ type: 'WITHDRAWAL', id: w.id, reference: w.reference, user: w.investor.fullName, amount: rm(w.amount), submittedAt: w.createdAt, waitingMinutes: wait(w.createdAt), link: '/admin/withdrawals' });
    if (want('INVESTMENT')) for (const i of await this.prisma.investment.findMany({ where: { status: 'UNDER_REVIEW' }, include: { investor: { select: { fullName: true } } }, take: 200 })) out.push({ type: 'INVESTMENT', id: i.id, reference: i.reference, user: i.investor.fullName, amount: rm(i.amount), submittedAt: i.createdAt, waitingMinutes: wait(i.createdAt), link: '/admin/investments' });
    if (want('KYC')) for (const k of await this.prisma.kycSubmission.findMany({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } }, include: { investor: { select: { fullName: true } } }, take: 200 })) out.push({ type: 'KYC', id: k.id, reference: `KYC-${k.id.slice(0, 8).toUpperCase()}`, user: k.investor.fullName, amount: null, submittedAt: k.submittedAt, waitingMinutes: wait(k.submittedAt), link: '/admin/kyc' });
    if (want('BANK_ACCOUNT')) for (const b of await this.prisma.bankAccount.findMany({ where: { status: 'PENDING' }, include: { investor: { select: { fullName: true } }, agent: { select: { fullName: true } } }, take: 200 })) out.push({ type: 'BANK_ACCOUNT', id: b.id, reference: `BANK-${b.id.slice(0, 8).toUpperCase()}`, user: b.investor?.fullName ?? b.agent?.fullName ?? '', amount: null, submittedAt: b.createdAt, waitingMinutes: wait(b.createdAt), link: '/admin/bank-accounts' });
    if (want('AGENT')) for (const g of await this.prisma.agent.findMany({ where: { status: 'APPLIED' }, take: 200 })) out.push({ type: 'AGENT', id: g.id, reference: `AGT-${g.id.slice(0, 8).toUpperCase()}`, user: g.fullName, amount: null, submittedAt: g.createdAt, waitingMinutes: wait(g.createdAt), link: '/admin/agents' });
    if (want('SUPPORT')) for (const t of await this.prisma.supportTicket.findMany({ where: { status: { not: 'CLOSED' } }, include: { user: { select: { email: true } } }, take: 200 })) out.push({ type: 'SUPPORT', id: t.id, reference: t.reference, user: t.user.email, amount: null, submittedAt: t.createdAt, waitingMinutes: wait(t.createdAt), link: '/admin/support' });
    if (want('SHARE_ORDER')) for (const s of await this.prisma.shareOrder.findMany({ where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } }, include: { investor: { select: { fullName: true } } }, take: 200 })) out.push({ type: 'SHARE_ORDER', id: s.id, reference: s.reference, user: s.investor.fullName, amount: rm(s.total), submittedAt: s.createdAt, waitingMinutes: wait(s.createdAt), link: '/admin/shares' });
    return out.sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
  }

  /** The number beside each admin menu item. */
  async badges() {
    const [dep, wd, inv, kyc, bank, agent, ticket, enq, order, comm, closure] = await Promise.all([
      this.prisma.deposit.count({ where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } } }),
      this.prisma.withdrawal.count({ where: { status: { in: ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] } } }),
      this.prisma.investment.count({ where: { status: 'UNDER_REVIEW' } }),
      this.prisma.kycSubmission.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
      this.prisma.bankAccount.count({ where: { status: 'PENDING' } }),
      this.prisma.agent.count({ where: { status: 'APPLIED' } }),
      this.prisma.supportTicket.count({ where: { status: { not: 'CLOSED' } } }),
      this.prisma.enquiry.count({ where: { handledAt: null } }),
      this.prisma.shareOrder.count({ where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } } }),
      this.prisma.commission.count({ where: { status: { in: ['PENDING', 'APPROVED'] } } }).then(async (n) => n + (await this.prisma.commissionRecovery.count({ where: { status: 'OPEN' } }))),
      this.prisma.user.count({ where: { closureRequestedAt: { not: null }, status: { not: 'CLOSED' } } as never }).catch(() => 0),
    ]);
    return { deposits: dep, withdrawals: wd, investments: inv, kyc, bankAccounts: bank, agents: agent, support: ticket + enq, enquiries: enq, shares: order, commissions: comm, closures: closure, approvals: dep + wd + inv + kyc + bank + agent + order };
  }

  // ───────────────────────── reports ─────────────────────────
  async report(name: string, q: ReportQuery): Promise<Report> {
    const gte = q.from ? new Date(q.from) : undefined;
    const lt = q.to ? addDays(new Date(q.to), 1) : undefined;
    const range = gte || lt ? { gte, lt } : undefined;
    switch (name) {
      case 'daily': {
        // One row per day in Malaysia time (UTC+8). With no dates given it shows the last 31 days.
        const my = (d: Date) => new Date(d.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
        const todayKl = my(new Date());
        const toDay = q.to && /^\d{4}-\d{2}-\d{2}$/.test(q.to) ? q.to : todayKl;
        const fromDay = q.from && /^\d{4}-\d{2}-\d{2}$/.test(q.from) ? q.from : my(new Date(Date.parse(`${toDay}T00:00:00Z`) - 30 * 86_400_000));
        const start = new Date(`${fromDay}T00:00:00+08:00`); const end = new Date(new Date(`${toDay}T00:00:00+08:00`).getTime() + 86_400_000);
        const r = { gte: start, lt: end };
        const agentOnly = q.agentId;
        const [inv, agents, invs, deps, wds, rets, comms] = await Promise.all([
          this.prisma.investor.findMany({ where: { createdAt: r, ...(agentOnly ? { agentId: agentOnly } : {}) }, select: { createdAt: true } }),
          this.prisma.agent.findMany({ where: { createdAt: r }, select: { createdAt: true } }),
          this.prisma.investment.findMany({ where: { createdAt: r, status: { notIn: ['CANCELLED', 'REJECTED'] }, ...(q.planId ? { planVersion: { planId: q.planId } } : {}), ...(agentOnly ? { agentId: agentOnly } : {}) }, select: { createdAt: true, amount: true } }),
          this.prisma.deposit.findMany({ where: { status: 'APPROVED', decidedAt: r }, select: { decidedAt: true, amount: true } }),
          this.prisma.withdrawal.findMany({ where: { status: 'PAID', updatedAt: r }, select: { updatedAt: true, amount: true } }),
          this.prisma.returnSchedule.findMany({ where: { status: 'PAID', paidAt: r }, select: { paidAt: true, profit: true, principal: true } }),
          this.prisma.commission.findMany({ where: { createdAt: r, status: { not: 'REVERSED' }, ...(agentOnly ? { agentId: agentOnly } : {}) }, select: { createdAt: true, amount: true, type: true } }),
        ]);
        type Row = { inv: number; ag: number; n: number; invAmt: bigint; dn: number; dep: bigint; wn: number; wd: bigint; ret: bigint; cd: bigint; cr: bigint };
        const days = new Map<string, Row>();
        for (let t = Date.parse(`${toDay}T00:00:00Z`); t >= Date.parse(`${fromDay}T00:00:00Z`); t -= 86_400_000) days.set(new Date(t).toISOString().slice(0, 10), { inv: 0, ag: 0, n: 0, invAmt: 0n, dn: 0, dep: 0n, wn: 0, wd: 0n, ret: 0n, cd: 0n, cr: 0n });
        const at = (d: Date) => days.get(my(d));
        inv.forEach((x) => { const a = at(x.createdAt); if (a) a.inv++; });
        agents.forEach((x) => { const a = at(x.createdAt); if (a) a.ag++; });
        invs.forEach((x) => { const a = at(x.createdAt); if (a) { a.n++; a.invAmt += toSen(x.amount.toString()); } });
        deps.forEach((x) => { const a = x.decidedAt && at(x.decidedAt); if (a) { a.dn++; a.dep += toSen(x.amount.toString()); } });
        wds.forEach((x) => { const a = at(x.updatedAt); if (a) { a.wn++; a.wd += toSen(x.amount.toString()); } });
        rets.forEach((x) => { const a = x.paidAt && at(x.paidAt); if (a) a.ret += toSen(x.profit.toString()) + toSen(x.principal.toString()); });
        comms.forEach((x) => { const a = at(x.createdAt); if (a) { if (x.type === 'REFERRAL') a.cr += toSen(x.amount.toString()); else a.cd += toSen(x.amount.toString()); } });
        const list = [...days.entries()];
        const rows = list.map(([k, v]) => [k, v.inv, v.ag, v.n, fromSen(v.invAmt), v.dn, fromSen(v.dep), v.wn, fromSen(v.wd), fromSen(v.ret), fromSen(v.cd), fromSen(v.cr), fromSen(v.dep - v.wd)]);
        const tot = <K extends keyof Row>(k: K) => list.reduce((t, [, v]) => t + (v[k] as never as bigint), 0n);
        const cnt = (k: 'inv' | 'ag' | 'n' | 'dn' | 'wn') => list.reduce((t, [, v]) => t + v[k], 0);
        return { name, title: `Daily report ${fromDay} to ${toDay} (Malaysia time)`, totals: { newInvestors: cnt('inv'), newAgents: cnt('ag'), investments: cnt('n'), investedRM: fromSen(tot('invAmt')), deposits: fromSen(tot('dep')), withdrawalsPaid: fromSen(tot('wd')), returnsPaid: fromSen(tot('ret')), directCommission: fromSen(tot('cd')), referralCommission: fromSen(tot('cr')), netCash: fromSen(tot('dep') - tot('wd')) },
          columns: ['Date', 'New investors', 'New agents', 'Investments', 'Invested (RM)', 'Deposits', 'Deposited (RM)', 'Withdrawals', 'Withdrawn (RM)', 'Returns paid (RM)', 'Direct commission (RM)', 'Referral commission (RM)', 'Net cash in (RM)'], rows };
      }
      case 'summary': {
        const [reg, deps, invs, rets, wds] = await Promise.all([
          this.prisma.user.findMany({ where: { role: 'INVESTOR', createdAt: range }, select: { createdAt: true } }),
          this.prisma.deposit.findMany({ where: { status: 'APPROVED', decidedAt: range }, select: { amount: true, decidedAt: true } }),
          this.prisma.investment.findMany({ where: { createdAt: range, ...(q.planId ? { planVersion: { planId: q.planId } } : {}) }, select: { amount: true, createdAt: true } }),
          this.prisma.returnSchedule.findMany({ where: { status: 'PAID', paidAt: range }, select: { profit: true, principal: true, paidAt: true } }),
          this.prisma.withdrawal.findMany({ where: { status: 'PAID', createdAt: range }, select: { amount: true, createdAt: true } }),
        ]);
        const days = new Map<string, { reg: number; dep: bigint; inv: bigint; ret: bigint; wd: bigint }>();
        const at = (d: Date) => { const k = day(d); if (!days.has(k)) days.set(k, { reg: 0, dep: 0n, inv: 0n, ret: 0n, wd: 0n }); return days.get(k)!; };
        reg.forEach((r) => { at(r.createdAt).reg++; });
        deps.forEach((d) => { if (d.decidedAt) at(d.decidedAt).dep += toSen(d.amount.toString()); });
        invs.forEach((i) => { at(i.createdAt).inv += toSen(i.amount.toString()); });
        rets.forEach((r) => { if (r.paidAt) at(r.paidAt).ret += toSen(r.profit.toString()) + toSen(r.principal.toString()); });
        wds.forEach((w) => { at(w.createdAt).wd += toSen(w.amount.toString()); });
        const rows = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, v]) => [k, v.reg, fromSen(v.dep), fromSen(v.inv), fromSen(v.ret), fromSen(v.wd)]);
        const sum = (i: number) => rows.reduce((s, r) => s + toSen(String(r[i])), 0n);
        return { name, title: 'Daily summary', totals: { registrations: reg.length, deposits: fromSen(sum(2)), investments: fromSen(sum(3)), returnsPaid: fromSen(sum(4)), withdrawals: fromSen(sum(5)) }, columns: ['Date', 'Registrations', 'Deposits (RM)', 'Investments (RM)', 'Returns paid (RM)', 'Withdrawals (RM)'], rows };
      }
      case 'investors': {
        const list = await this.prisma.investor.findMany({ where: { createdAt: range, ...(q.agentId ? { agentId: q.agentId } : {}), ...(q.status ? { kycStatus: q.status as never } : {}) }, include: { user: { select: { email: true, status: true } }, investments: { select: { amount: true, status: true } } }, orderBy: { createdAt: 'desc' }, take: 5000 });
        const rows = list.map((i) => { const live = i.investments.filter((x) => x.status === 'ACTIVE'); return [i.fullName, i.user.email, i.country, i.kycStatus, i.user.status, live.length, fromSen(live.reduce((s, x) => s + toSen(x.amount.toString()), 0n)), day(i.createdAt)]; });
        return { name, title: 'Investor report', totals: { investors: rows.length }, columns: ['Name', 'Email', 'Country', 'KYC', 'Account', 'Active investments', 'Active principal (RM)', 'Joined'], rows };
      }
      case 'agents': {
        const list = await this.prisma.agent.findMany({ where: { createdAt: range, ...(q.status ? { status: q.status as never } : {}) }, include: { investors: { include: { investments: { select: { amount: true, status: true } } } } }, orderBy: { createdAt: 'desc' }, take: 2000 });
        const comm = await this.prisma.commission.groupBy({ by: ['agentId', 'status'], _sum: { amount: true } });
        const rows = list.map((a) => {
          const total = a.investors.flatMap((i) => i.investments).filter((x) => x.status !== 'CANCELLED' && x.status !== 'REJECTED').reduce((s, x) => s + toSen(x.amount.toString()), 0n);
          const due = comm.filter((c) => c.agentId === a.id && (c.status === 'PENDING' || c.status === 'APPROVED')).reduce((s, c) => s + toSen((c._sum.amount ?? 0).toString()), 0n);
          return [a.fullName, a.referralCode ?? '', a.status, a.investors.length, fromSen(total), fromSen(due), day(a.createdAt)];
        });
        return { name, title: 'Agent report', totals: { agents: rows.length }, columns: ['Agent', 'Code', 'Status', 'Customers', 'Invested (RM)', 'Commission due (RM)', 'Joined'], rows };
      }
      case 'plans': {
        const plans = await this.prisma.plan.findMany({ where: q.planId ? { id: q.planId } : undefined, include: { currentVersion: true, versions: { include: { investments: { select: { amount: true, status: true } } } } } });
        const rows = plans.map((p) => {
          const inv = p.versions.flatMap((v) => v.investments).filter((x) => !['CANCELLED', 'REJECTED'].includes(x.status));
          const amount = inv.reduce((s, x) => s + toSen(x.amount.toString()), 0n);
          const cap = p.currentVersion ? toSen(p.currentVersion.totalCapacity.toString()) : 0n;
          return [p.code, p.currentVersion?.name ?? '', p.status, p.currentVersion?.version ?? '', inv.length, fromSen(amount), p.currentVersion ? fromSen(cap) : '0.00'];
        });
        return { name, title: 'Plan report', totals: { plans: rows.length }, columns: ['Code', 'Name', 'Status', 'Version', 'Investments', 'Invested (RM)', 'Capacity (RM)'], rows };
      }
      case 'maturity': {
        const list = await this.prisma.returnSchedule.findMany({ where: { dueDate: range ? { gte: gte, lt } : undefined, ...(q.status ? { status: q.status as never } : {}), ...(q.planId ? { investment: { planVersion: { planId: q.planId } } } : {}) }, include: { investment: { select: { reference: true, investor: { select: { fullName: true } } } } }, orderBy: { dueDate: 'asc' }, take: 5000 });
        const rows = list.map((r) => [day(r.dueDate), r.investment.reference, r.investment.investor.fullName, num(r.principal), num(r.profit), r.status]);
        return { name, title: 'Maturity report', totals: { items: rows.length, profit: fromSen(list.reduce((s, r) => s + toSen(r.profit.toString()), 0n)), principal: fromSen(list.reduce((s, r) => s + toSen(r.principal.toString()), 0n)) }, columns: ['Due date', 'Investment', 'Investor', 'Principal (RM)', 'Profit (RM)', 'Status'], rows };
      }
      case 'obligations': {
        const [avail, reserved, invested, pool, owner, gap, cap] = await Promise.all([
          this.prisma.ledgerAccount.aggregate({ where: { type: 'INVESTOR_AVAILABLE' }, _sum: { balance: true } }), this.prisma.ledgerAccount.aggregate({ where: { type: 'INVESTOR_RESERVED' }, _sum: { balance: true } }),
          this.prisma.ledgerAccount.aggregate({ where: { type: 'INVESTOR_INVESTED' }, _sum: { balance: true } }), this.ledger.balance({ type: 'RETURN_POOL' }), this.ledger.balance({ type: 'OWNER_MONEY' }), this.gap(), this.ledger.balance({ type: 'CAPITAL_IN_BUSINESS' }),
        ]);
        const unpaid = await this.prisma.returnSchedule.aggregate({ where: { status: { not: 'PAID' }, investment: { status: { in: ['ACTIVE', 'MATURED', 'RETURN_PROCESSING'] } } }, _sum: { profit: true, principal: true } });
        const rows: (string | number)[][] = [
          ['Wallet balances owed to investors', num(avail._sum.balance)], ['Held for pending requests', num(reserved._sum.balance)], ['Principal in active investments', num(invested._sum.balance)],
          ['Principal still outside (in the business)', fromSen(cap)], ['Profit still owed (not yet paid)', num(unpaid._sum.profit)], ['Principal still owed (not yet paid)', num(unpaid._sum.principal)],
          ['Real profit available (return pool)', fromSen(pool)], ['Funding gap', fromSen(gap)], ['Owner contributions', fromSen(owner)],
        ];
        return { name, title: 'Obligations report', totals: { profitAvailable: fromSen(pool), fundingGap: fromSen(gap) }, columns: ['Item', 'Amount (RM)'], rows };
      }
      case 'deposits': {
        const list = await this.prisma.deposit.findMany({ where: { createdAt: range, ...(q.status ? { status: q.status as never } : {}) }, include: { investor: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' }, take: 5000 });
        const reviewers = await this.prisma.user.findMany({ where: { id: { in: list.map((d) => d.reviewerId).filter((x): x is string => !!x) } }, select: { id: true, email: true } });
        const rows = list.map((d) => [d.reference, d.investor.fullName, num(d.amount), d.status, reviewers.find((r) => r.id === d.reviewerId)?.email ?? '', d.decidedAt ? Math.round((d.decidedAt.getTime() - d.createdAt.getTime()) / 60_000) : '', day(d.createdAt)]);
        return { name, title: 'Deposits report', totals: { deposits: rows.length, approved: fromSen(list.filter((d) => d.status === 'APPROVED').reduce((s, d) => s + toSen(d.amount.toString()), 0n)) }, columns: ['Reference', 'Investor', 'Amount (RM)', 'Status', 'Reviewer', 'Minutes taken', 'Date'], rows };
      }
      case 'withdrawals': {
        const list = await this.prisma.withdrawal.findMany({ where: { createdAt: range, ...(q.status ? { status: q.status as never } : {}) }, include: { investor: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' }, take: 5000 });
        const rows = list.map((w) => [w.reference, w.investor.fullName, num(w.amount), num(w.fee), w.status, w.paymentDate ? Math.round((w.paymentDate.getTime() - w.createdAt.getTime()) / 60_000) : '', day(w.createdAt)]);
        return { name, title: 'Withdrawals report', totals: { withdrawals: rows.length, paid: fromSen(list.filter((w) => w.status === 'PAID').reduce((s, w) => s + toSen(w.amount.toString()), 0n)) }, columns: ['Reference', 'Investor', 'Amount (RM)', 'Fee (RM)', 'Status', 'Minutes to pay', 'Date'], rows };
      }
      case 'balance-check': {
        const runs = await this.prisma.reconciliationRun.findMany({ orderBy: { ranAt: 'desc' }, take: 60 });
        const rows = runs.map((r) => { const d = r.details as { cash?: string; owedToInvestors?: string; problems?: unknown[] }; return [r.ranAt.toISOString().slice(0, 16).replace('T', ' '), d.cash ?? '', d.owedToInvestors ?? '', (d.problems ?? []).length, r.ok ? 'OK' : 'DIFFERENCE']; });
        return { name, title: 'Balance check', totals: { runs: rows.length, withDifferences: runs.filter((r) => !r.ok).length }, columns: ['Checked at', 'Cash (RM)', 'Owed to investors (RM)', 'Differences', 'Result'], rows };
      }
      case 'audit': {
        const list = await this.prisma.auditLog.findMany({ where: { createdAt: range }, orderBy: { createdAt: 'desc' }, take: 5000 });
        const rows = list.map((a) => [a.createdAt.toISOString().slice(0, 19).replace('T', ' '), a.actorId ?? 'system', a.action, `${a.recordType ?? ''} ${a.recordId ?? ''}`.trim(), a.reason ?? '', a.ipAddress ?? '']);
        return { name, title: 'Audit report', totals: { entries: rows.length }, columns: ['Time', 'Person', 'Action', 'Record', 'Reason', 'IP address'], rows };
      }
      default: throw new BadRequestException({ code: 'UNKNOWN_REPORT', message: 'This report does not exist.' });
    }
  }

  csv(r: Report) {
    const esc = (v: string | number) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; // a leading =,+,-,@ would run as a spreadsheet formula
    return [r.columns.map(esc).join(','), ...r.rows.map((row) => row.map(esc).join(','))].join('\n');
  }

  async xlsx(r: Report) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(r.title.slice(0, 30));
    ws.addRow(r.columns).font = { bold: true };
    for (const row of r.rows) ws.addRow(row.map((c) => (typeof c === 'string' && /^[=+\-@]/.test(c) ? `'${c}` : c)));
    ws.columns.forEach((c) => { c.width = 22; });
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
}
