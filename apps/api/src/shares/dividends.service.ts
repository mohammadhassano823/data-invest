import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { fromSen, toSen, todayMY } from '@datainvest/shared';
import type { Role } from '../generated/prisma/enums';
import { rm } from '../common/money';
import { AuditService } from '../common/services/audit.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

type Actor = { id: string; role: Role };

/** A dividend is paid only from real profit that was recorded with proof, exactly like a return (rule 8). */
@Injectable()
export class DividendsService {
  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly audit: AuditService, private readonly notes: NotificationsService) {}

  async declare(d: { categoryId: string; amountPerShare: string; recordDate: string; paymentDate: string; receiptId: string }, a: Actor, ip?: string) {
    if (d.recordDate > todayMY()) throw new BadRequestException({ code: 'VALIDATION', field: 'recordDate', message: 'The record date cannot be in the future.' });
    if (d.paymentDate < d.recordDate) throw new BadRequestException({ code: 'VALIDATION', field: 'paymentDate', message: 'The payment date must be on or after the record date.' });
    const perMicro = BigInt(Math.round(Number(d.amountPerShare) * 10_000)); // 4 decimals
    if (perMicro <= 0n) throw new BadRequestException({ code: 'VALIDATION', field: 'amountPerShare', message: 'Enter an amount more than zero.' });
    return this.prisma.$transaction(async (tx) => {
      const cat = await tx.shareCategory.findUnique({ where: { id: d.categoryId } });
      if (!cat) throw new NotFoundException();
      const holders = await tx.shareholding.findMany({ where: { categoryId: d.categoryId, quantity: { gt: 0 } } });
      if (holders.length === 0) throw new UnprocessableEntityException({ code: 'NO_HOLDERS', message: 'Nobody holds shares in this class yet.' });
      const rows = holders.map((h) => ({ investorId: h.investorId, quantity: h.quantity, sen: (BigInt(h.quantity) * perMicro) / 100n })).filter((r) => r.sen > 0n);
      const total = rows.reduce((s, r) => s + r.sen, 0n);
      if (total <= 0n) throw new UnprocessableEntityException({ code: 'TOO_SMALL', message: 'This amount per share is too small to pay anyone a sen.' });
      const div = await tx.dividend.create({ data: { categoryId: d.categoryId, amountPerShare: d.amountPerShare, recordDate: new Date(d.recordDate), paymentDate: new Date(d.paymentDate), receiptId: d.receiptId, totalAmount: fromSen(total), declaredById: a.id } })
        .catch((e: Error) => { if (/more than the profit left/.test(e.message)) throw new UnprocessableEntityException({ code: 'RECEIPT_TOO_SMALL', message: 'The chosen profit receipt does not have enough real profit left for this dividend.' }); throw e; });
      await tx.dividendPayout.createMany({ data: rows.map((r) => ({ dividendId: div.id, investorId: r.investorId, quantity: r.quantity, amount: fromSen(r.sen) })) });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'DIVIDEND_DECLARED', recordType: 'Dividend', recordId: div.id, newValue: { total: fromSen(total), perShare: d.amountPerShare, holders: rows.length }, ipAddress: ip }, tx);
      return { id: div.id, total: fromSen(total), holders: rows.length };
    }, { timeout: 60_000 });
  }

  async pay(id: string, a: Actor, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const claim = await tx.dividend.updateMany({ where: { id, status: 'DECLARED' }, data: { status: 'PAID', paidAt: new Date() } });
      if (claim.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This dividend is not waiting to be paid.' });
      const payouts = await tx.dividendPayout.findMany({ where: { dividendId: id, paid: false }, include: { dividend: { include: { category: true } } } });
      for (const p of payouts) {
        const inv = await tx.investor.findUniqueOrThrow({ where: { id: p.investorId } });
        await this.ledger.post({ type: 'DIVIDEND_PAID', idempotencyKey: `dividend:${id}:${p.investorId}`, description: `Dividend ${p.dividend.category.name}`, linkedType: 'DIVIDEND', linkedId: id, createdById: a.id,
          moves: [{ from: { type: 'RETURN_POOL' }, to: { type: 'INVESTOR_AVAILABLE', userId: inv.userId }, amount: toSen(p.amount.toString()) }] }, tx);
        await tx.dividendPayout.update({ where: { id: p.id }, data: { paid: true } });
        await this.notes.notify({ userId: inv.userId, type: 'RETURN', title: 'Dividend paid', message: `RM ${rm(p.amount)} dividend on ${p.quantity} × ${p.dividend.category.name} was added to your wallet.`, link: '/investor/wallet' }, tx);
      }
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'DIVIDEND_PAID', recordType: 'Dividend', recordId: id, newValue: { payouts: payouts.length }, ipAddress: ip }, tx);
      return { ok: true, paid: payouts.length };
    }, { timeout: 120_000, maxWait: 20_000 });
  }

  async list() {
    const rows = await this.prisma.dividend.findMany({ orderBy: { createdAt: 'desc' }, take: 100, include: { category: { select: { name: true } }, receipt: { select: { reference: true } }, _count: { select: { payouts: true } } } });
    return rows.map((r) => ({ id: r.id, shareClass: r.category.name, amountPerShare: r.amountPerShare.toString(), total: rm(r.totalAmount), holders: r._count.payouts, receipt: r.receipt.reference, recordDate: r.recordDate.toISOString().slice(0, 10), paymentDate: r.paymentDate.toISOString().slice(0, 10), status: r.status }));
  }

  async mine(userId: string) {
    const inv = await this.prisma.investor.findUnique({ where: { userId } });
    if (!inv) return [];
    const rows = await this.prisma.dividendPayout.findMany({ where: { investorId: inv.id }, orderBy: { createdAt: 'desc' }, take: 100, include: { dividend: { include: { category: { select: { name: true } } } } } });
    return rows.map((p) => ({ shareClass: p.dividend.category.name, quantity: p.quantity, amount: rm(p.amount), paid: p.paid, paymentDate: p.dividend.paymentDate.toISOString().slice(0, 10) }));
  }
}
