import { Injectable } from '@nestjs/common';
import { fromSen, toSen, todayMY } from '@datainvest/shared';
import type { Prisma } from '../generated/prisma/client';
import type { CommissionType } from '../generated/prisma/enums';
import { AuditService } from '../common/services/audit.service';
import { SettingsService } from '../common/services/settings.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';

type Actor = { id: string; role: 'SUPER_ADMIN' | 'AGENT' | 'INVESTOR' | 'AUDITOR' };

/**
 * Commission is off until the Super Admin switches it on. When on, an approved investment earns two separate commissions:
 *  - DIRECT: the agent who brought the investor.
 *  - REFERRAL: the agent who recruited that agent (one level only, never higher).
 * Each has its own rule set (percentage or fixed amount, plans, minimum investment) and is calculated and recorded on its own.
 */
@Injectable()
export class CommissionService {
  constructor(
    private readonly settings: SettingsService, private readonly notes: NotificationsService,
    private readonly ledger: LedgerService, private readonly audit: AuditService,
  ) {}

  /** The rule that applies today: a rule for this plan first, then a rule for all plans; the investment must reach its minimum. */
  private async findRule(tx: Prisma.TransactionClient, type: CommissionType, planId: string, amount: bigint) {
    const today = new Date(todayMY());
    const open = { type, earningEvent: 'INVESTMENT_ACTIVATED', startsOn: { lte: today }, OR: [{ endsOn: null }, { endsOn: { gte: today } }] };
    const meets = (r: { minInvestment: { toString(): string } | null }) => !r.minInvestment || toSen(r.minInvestment.toString()) <= amount;
    const forPlan = (await tx.commissionRule.findMany({ where: { ...open, planId }, orderBy: { startsOn: 'desc' } })).find(meets);
    return forPlan ?? (await tx.commissionRule.findMany({ where: { ...open, planId: null }, orderBy: { startsOn: 'desc' } })).find(meets) ?? null;
  }

  private amountFor(rule: { ratePercent: { toString(): string }; fixedAmount: { toString(): string } | null }, invested: bigint) {
    let amount: bigint;
    if (rule.fixedAmount) amount = toSen(rule.fixedAmount.toString());
    else {
      const bp = BigInt(Math.round(Number(rule.ratePercent.toString()) * 10_000)); // rate has up to four decimals
      amount = (invested * bp + 500_000n) / 1_000_000n;
    }
    return amount > invested ? invested : amount; // a commission can never be more than the investment
  }

  private async eligible(tx: Prisma.TransactionClient, agentId: string) {
    const a = await tx.agent.findUnique({ where: { id: agentId }, include: { user: { select: { status: true } } } });
    return a && a.status === 'APPROVED' && a.user.status === 'ACTIVE' ? a : null;
  }

  /** Called once when an investment becomes active. Safe to call again: a second call creates nothing. */
  async accrue(tx: Prisma.TransactionClient, investmentId: string) {
    if (!(await this.settings.get('commission.enabled'))) return [];
    const inv = await tx.investment.findUnique({ where: { id: investmentId }, include: { planVersion: true } });
    if (!inv?.agentId) return [];
    const invested = toSen(inv.amount.toString());
    const made: { id: string }[] = [];

    const direct = await this.eligible(tx, inv.agentId);
    const links: { type: CommissionType; to: NonNullable<typeof direct> }[] = [];
    if (direct) {
      links.push({ type: 'DIRECT', to: direct });
      // The recruiter at the time the investment is approved earns the referral commission. One level only.
      if (direct.recruitedByAgentId && direct.recruitedByAgentId !== direct.id) {
        const recruiter = await this.eligible(tx, direct.recruitedByAgentId);
        if (recruiter) links.push({ type: 'REFERRAL', to: recruiter });
      }
    }
    for (const l of links) {
      if (await tx.commission.findUnique({ where: { investmentId_type: { investmentId, type: l.type } } })) continue; // never twice
      const rule = await this.findRule(tx, l.type, inv.planVersion.planId, invested);
      if (!rule) continue;
      const amount = this.amountFor(rule, invested);
      if (amount <= 0n) continue;
      const c = await tx.commission.create({ data: {
        agentId: l.to.id, investmentId, type: l.type, sourceAgentId: direct!.id, ruleId: rule.id,
        ratePercent: rule.fixedAmount ? 0 : rule.ratePercent, fixedAmount: rule.fixedAmount, amount: fromSen(amount),
      } });
      await this.audit.log({ actorId: null, actorRole: null, action: 'COMMISSION_CALCULATED', recordType: 'Commission', recordId: c.id,
        newValue: { type: l.type, agent: l.to.id, source: direct!.id, investmentId, invested: fromSen(invested), rule: rule.id, ratePercent: rule.ratePercent.toString(), fixedAmount: rule.fixedAmount?.toString() ?? null, amount: fromSen(amount) } }, tx);
      await this.notes.notify({ userId: l.to.userId, type: 'COMMISSION', title: l.type === 'REFERRAL' ? 'Referral commission earned' : 'Commission earned', message: `A ${l.type === 'REFERRAL' ? 'referral ' : ''}commission of RM ${fromSen(amount)} is waiting for approval.`, link: '/agent/commissions' }, tx);
      made.push(c);
    }
    return made;
  }

  /** Reverses one commission. A pending one just stops; an approved one is also taken back out of the books. A paid one cannot be reversed here. */
  async reverse(tx: Prisma.TransactionClient, id: string, reason: string, a: Actor, ip?: string) {
    const c = await tx.commission.findUnique({ where: { id }, include: { agent: true } });
    if (!c) return 'MISSING' as const;
    const r = await tx.commission.updateMany({ where: { id, status: { in: ['PENDING', 'APPROVED'] } }, data: { status: 'REVERSED', reversalReason: reason } });
    if (r.count === 0) return 'LOCKED' as const;
    if (c.status === 'APPROVED') {
      const amount = toSen(c.amount.toString());
      await this.ledger.post({ type: 'REVERSAL', idempotencyKey: `commission-reverse:${id}`, description: 'Commission reversed', reason, linkedType: 'COMMISSION', linkedId: id, createdById: a.id, moves: [
        { from: { type: 'COMMISSION_COST' }, to: { type: 'EXTERNAL' }, amount }, { from: { type: 'AGENT_PAYABLE', userId: c.agent.userId }, to: { type: 'EXTERNAL' }, amount }] }, tx);
    }
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_REVERSED', recordType: 'Commission', recordId: id, reason, newValue: { type: c.type }, ipAddress: ip }, tx);
    return 'DONE' as const;
  }

  /** When an investment is reversed, both its commissions (direct and referral) are reversed. Paid ones are listed so they can be handled by hand. */
  async reverseForInvestment(tx: Prisma.TransactionClient, investmentId: string, reason: string, a: Actor, ip?: string) {
    const rows = await tx.commission.findMany({ where: { investmentId }, select: { id: true, status: true } });
    const reversed: string[] = []; const paid: string[] = [];
    for (const c of rows) {
      if (c.status === 'PAID') { paid.push(c.id); continue; }
      if (c.status === 'REVERSED') continue;
      if ((await this.reverse(tx, c.id, reason, a, ip)) === 'DONE') reversed.push(c.id);
    }
    // A commission that was already paid cannot be undone by a button: the money has left. It becomes a recovery the Super Admin must follow up.
    for (const id of paid) {
      const c = await tx.commission.findUniqueOrThrow({ where: { id } });
      const rec = await tx.commissionRecovery.upsert({ where: { commissionId: id }, update: {}, create: { commissionId: id, investmentId, agentId: c.agentId, amount: c.amount, reason } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMMISSION_RECOVERY_REQUIRED', recordType: 'CommissionRecovery', recordId: rec.id, reason, newValue: { commissionId: id, investmentId, agentId: c.agentId, amount: c.amount.toString() }, ipAddress: ip }, tx);
      const admins = await tx.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } });
      for (const u of admins) await this.notes.notify({ userId: u.id, type: 'COMMISSION', title: 'Paid commission must be recovered', message: `RM ${c.amount.toString()} was already paid to an agent for an investment that was reversed.`, link: '/admin/commissions' }, tx);
    }
    return { reversed, paid };
  }
}
