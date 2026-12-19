import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { fromSen, toSen, todayMY } from '@datainvest/shared';
import type { Role } from '../generated/prisma/enums';
import { rm } from '../common/money';
import { AuditService } from '../common/services/audit.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '../generated/prisma/client';

type Actor = { id: string; role: Role };
const LIVE = ['ACTIVE', 'MATURED', 'RETURN_PROCESSING'];

@Injectable()
export class LossService {
  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly audit: AuditService, private readonly notes: NotificationsService) {}

  private check(proofKey: string, lossDate: string, reason: string) {
    if (!proofKey.startsWith('proofs/')) throw new BadRequestException({ code: 'PROOF_REQUIRED', field: 'proofKey', message: 'Upload the proof of the loss first.' });
    if (lossDate > todayMY()) throw new BadRequestException({ code: 'VALIDATION', field: 'lossDate', message: 'The date cannot be in the future.' });
    if (reason.trim().length < 10) throw new BadRequestException({ code: 'VALIDATION', field: 'reason', message: 'Please explain what happened (at least 10 characters). The investor will see this.' });
  }

  /** The lost money leaves the investor's invested balance and the business's cash. Both sides go down together, so the books stay balanced. */
  private async apply(tx: Prisma.TransactionClient, investmentId: string, amount: bigint, lossDate: string, reason: string, proofKey: string, a: Actor, batch: string) {
    const inv = await tx.investment.findUnique({ where: { id: investmentId }, include: { investor: true, losses: true } });
    if (!inv) throw new NotFoundException();
    if (!LIVE.includes(inv.status)) throw new UnprocessableEntityException({ code: 'WRONG_STATE', message: 'A loss can only be recorded on an investment that is running.' });
    const already = inv.losses.reduce((s, l) => s + toSen(rm(l.amount)), 0n);
    if (already + amount > toSen(rm(inv.amount))) throw new UnprocessableEntityException({ code: 'LOSS_TOO_BIG', message: `Losses cannot be more than the amount invested (RM ${rm(inv.amount)}).` });

    const loss = await tx.investmentLoss.create({ data: { investmentId, amount: fromSen(amount), lossDate: new Date(lossDate), reason, proofKey, recordedById: a.id } });
    // The cash that is lost: first from money sent to the business, the rest from the bank.
    const inBusiness = await this.ledger.balance({ type: 'CAPITAL_IN_BUSINESS' });
    const fromBusiness = inBusiness >= amount ? amount : inBusiness;
    const fromBank = amount - fromBusiness;
    const moves = [
      { from: { type: 'INVESTOR_INVESTED' as const, userId: inv.investor.userId }, to: { type: 'EXTERNAL' as const }, amount },
      ...(fromBusiness > 0n ? [{ from: { type: 'CAPITAL_IN_BUSINESS' as const }, to: { type: 'EXTERNAL' as const }, amount: fromBusiness }] : []),
      ...(fromBank > 0n ? [{ from: { type: 'INVESTOR_MONEY_BANK' as const }, to: { type: 'EXTERNAL' as const }, amount: fromBank }] : []),
    ];
    await this.ledger.post({ type: 'LOSS_RECORDED', idempotencyKey: `loss:${loss.id}`, description: `Loss on ${inv.reference}`, reason, linkedType: 'INVESTMENT', linkedId: investmentId, createdById: a.id, moves }, tx);
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'LOSS_RECORDED', recordType: 'Investment', recordId: investmentId, newValue: { amount: fromSen(amount), batch }, reason }, tx);
    await this.notes.notify({ userId: inv.investor.userId, type: 'INVESTMENT', title: 'A loss was recorded', message: `A loss of RM ${fromSen(amount)} was recorded on ${inv.reference}. Reason: ${reason}`, link: '/investor/portfolio' }, tx);
    return loss.id;
  }

  async onInvestment(investmentId: string, dto: { amount: string; lossDate: string; reason: string; proofKey: string }, a: Actor) {
    this.check(dto.proofKey, dto.lossDate, dto.reason);
    const amount = toSen(dto.amount);
    if (amount <= 0n) throw new BadRequestException({ code: 'VALIDATION', field: 'amount', message: 'Enter an amount more than zero.' });
    return this.prisma.$transaction(async (tx) => ({ id: await this.apply(tx, investmentId, amount, dto.lossDate, dto.reason, dto.proofKey, a, 'single') }));
  }

  /** A loss of a percentage of the principal, shared across every running investment in one plan. */
  async onPlan(planId: string, dto: { percent: string; lossDate: string; reason: string; proofKey: string }, a: Actor) {
    this.check(dto.proofKey, dto.lossDate, dto.reason);
    const pct = Number(dto.percent);
    if (!(pct > 0 && pct <= 100)) throw new BadRequestException({ code: 'VALIDATION', field: 'percent', message: 'Enter a percentage between 0 and 100.' });
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.investment.findMany({ where: { planVersion: { planId }, status: { in: LIVE as never } }, include: { losses: true } });
      if (rows.length === 0) throw new UnprocessableEntityException({ code: 'NOTHING_TO_DO', message: 'This plan has no running investments.' });
      const batch = `plan:${planId}:${Date.now()}`;
      let total = 0n, count = 0;
      for (const i of rows) {
        const principal = toSen(rm(i.amount));
        const lost = i.losses.reduce((s, l) => s + toSen(rm(l.amount)), 0n);
        // Share of the original principal, never more than what is still left.
        const share = (principal * BigInt(Math.round(pct * 100))) / 10000n;
        const amount = share > principal - lost ? principal - lost : share;
        if (amount <= 0n) continue;
        await this.apply(tx, i.id, amount, dto.lossDate, dto.reason, dto.proofKey, a, batch);
        total += amount; count++;
      }
      return { investments: count, total: fromSen(total) };
    }, { timeout: 120_000, maxWait: 20_000 });
  }
}
