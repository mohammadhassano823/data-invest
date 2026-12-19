import { Injectable } from '@nestjs/common';
import { fromSen, toSen, todayMY } from '@datainvest/shared';
import type { Prisma } from '../generated/prisma/client';
import { SettingsService } from '../common/services/settings.service';
import { NotificationsService } from '../notifications/notifications.service';

/** Commission is off until the client confirms it in writing. When on, it is one level only: the agent who referred the investor. */
@Injectable()
export class CommissionService {
  constructor(private readonly settings: SettingsService, private readonly notes: NotificationsService) {}

  async accrue(tx: Prisma.TransactionClient, investmentId: string) {
    if (!(await this.settings.get('commission.enabled'))) return null;
    const inv = await tx.investment.findUnique({ where: { id: investmentId }, include: { planVersion: true } });
    if (!inv?.agentId) return null;
    const agent = await tx.agent.findUnique({ where: { id: inv.agentId }, include: { user: { select: { status: true } } } });
    if (!agent || agent.status !== 'APPROVED' || agent.user.status !== 'ACTIVE') return null;
    const today = new Date(todayMY());
    const open = { earningEvent: 'INVESTMENT_ACTIVATED', startsOn: { lte: today }, OR: [{ endsOn: null }, { endsOn: { gte: today } }] };
    const rule =
      (await tx.commissionRule.findFirst({ where: { ...open, planId: inv.planVersion.planId }, orderBy: { startsOn: 'desc' } })) ??
      (await tx.commissionRule.findFirst({ where: { ...open, planId: null }, orderBy: { startsOn: 'desc' } }));
    if (!rule) return null;
    // rate has up to four decimals
    const bp = BigInt(Math.round(Number(rule.ratePercent.toString()) * 10_000));
    const amount = (toSen(inv.amount.toString()) * bp + 500_000n) / 1_000_000n;
    if (amount <= 0n) return null;
    const c = await tx.commission.create({ data: { agentId: agent.id, investmentId, ratePercent: rule.ratePercent, amount: fromSen(amount) } });
    await this.notes.notify({ userId: agent.userId, type: 'COMMISSION', title: 'Commission earned', message: `A commission of RM ${fromSen(amount)} is waiting for approval.`, link: '/agent/commissions' }, tx);
    return c;
  }
}
