import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { fromSen, toSen } from '@datainvest/shared';
import type { Role } from '../generated/prisma/enums';
import { rm } from '../common/money';
import { AccessService } from '../common/services/access.service';
import { AuditService } from '../common/services/audit.service';
import { ReferenceService } from '../common/services/reference.service';
import { SettingsService } from '../common/services/settings.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateShareOrderDto, ShareCategoryDto, SharePriceDto } from './shares.dto';

type Actor = { id: string; role: Role };
const BANK = { type: 'INVESTOR_MONEY_BANK' } as const;
const COMPANY = { type: 'COMPANY_BANK' } as const;
const EQUITY = { type: 'SHARE_MONEY' } as const;
const PENDING = ['UNDER_REVIEW', 'PENDING', 'PAYMENT_PENDING'] as const;
const day = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class SharesService {
  constructor(
    private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly access: AccessService,
    private readonly refs: ReferenceService, private readonly settings: SettingsService, private readonly audit: AuditService,
    private readonly notes: NotificationsService,
  ) {}

  /** Shares stay switched off until the client confirms in writing (section on conditional features). */
  async assertOpen() {
    if (!(await this.settings.get('shares.enabled'))) {
      throw new ForbiddenException({ code: 'SHARES_NOT_OPEN', message: 'Shares are not open yet.' });
    }
  }

  async status() {
    return { enabled: await this.settings.get('shares.enabled'), terms: await this.settings.get('shares.terms') };
  }

  async setEnabled(enabled: boolean, reason: string, a: Actor, ip?: string) {
    await this.settings.set('shares.enabled', enabled);
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: enabled ? 'SHARES_ENABLED' : 'SHARES_DISABLED', recordType: 'Setting', recordId: 'shares.enabled', reason, ipAddress: ip });
    return this.status();
  }

  // ───────── categories ─────────
  private catView(c: { id: string; name: string; rights: string; pricePerShare: unknown; authorizedQuantity: number; issuedQuantity: number; minQuantity: number; maxPerInvestor: number | null; active: boolean }, pending = 0) {
    return {
      id: c.id, name: c.name, rights: c.rights, pricePerShare: rm(c.pricePerShare as never), authorizedQuantity: c.authorizedQuantity, issuedQuantity: c.issuedQuantity,
      pendingQuantity: pending, availableQuantity: c.authorizedQuantity - c.issuedQuantity - pending, minQuantity: c.minQuantity, maxPerInvestor: c.maxPerInvestor, active: c.active,
    };
  }
  private async pendingByCategory() {
    const g = await this.prisma.shareOrder.groupBy({ by: ['categoryId'], where: { status: { in: [...PENDING] } }, _sum: { quantity: true } });
    return new Map(g.map((x) => [x.categoryId, x._sum.quantity ?? 0]));
  }

  async openCategories() {
    await this.assertOpen();
    const [rows, pend] = await Promise.all([this.prisma.shareCategory.findMany({ where: { active: true }, orderBy: { name: 'asc' } }), this.pendingByCategory()]);
    return rows.map((c) => this.catView(c, pend.get(c.id) ?? 0));
  }

  async adminCategories() {
    const [rows, pend] = await Promise.all([this.prisma.shareCategory.findMany({ orderBy: { createdAt: 'asc' } }), this.pendingByCategory()]);
    return rows.map((c) => this.catView(c, pend.get(c.id) ?? 0));
  }

  private checkCategory(d: ShareCategoryDto) {
    if (toSen(d.pricePerShare) <= 0n) throw new BadRequestException({ code: 'VALIDATION', field: 'pricePerShare', message: 'The price must be more than zero.' });
    if (d.minQuantity > d.authorizedQuantity) throw new BadRequestException({ code: 'VALIDATION', field: 'minQuantity', message: 'The smallest order cannot be more than the shares authorised.' });
    if (d.maxPerInvestor && d.maxPerInvestor < d.minQuantity) throw new BadRequestException({ code: 'VALIDATION', field: 'maxPerInvestor', message: 'The most one person can hold cannot be less than the smallest order.' });
  }

  async createCategory(d: ShareCategoryDto, a: Actor, ip?: string) {
    this.checkCategory(d);
    const exists = await this.prisma.shareCategory.findUnique({ where: { name: d.name } });
    if (exists) throw new ConflictException({ code: 'DUPLICATE', field: 'name', message: 'A share class with this name already exists.' });
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.shareCategory.create({ data: { name: d.name, rights: d.rights, pricePerShare: d.pricePerShare, authorizedQuantity: d.authorizedQuantity, minQuantity: d.minQuantity, maxPerInvestor: d.maxPerInvestor ?? null, active: d.active } });
      await tx.sharePriceHistory.create({ data: { categoryId: c.id, price: d.pricePerShare } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'SHARE_CLASS_CREATED', recordType: 'ShareCategory', recordId: c.id, newValue: { name: d.name, price: d.pricePerShare, authorized: d.authorizedQuantity }, ipAddress: ip }, tx);
      return this.catView(c);
    });
  }

  /** The price, rights and limits can change for new orders. The number issued can never fall below what is already issued. */
  async updateCategory(id: string, d: ShareCategoryDto, a: Actor, ip?: string) {
    this.checkCategory(d);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ShareCategory" WHERE id = ${id} FOR UPDATE`;
      const c = await tx.shareCategory.findUnique({ where: { id } });
      if (!c) throw new NotFoundException();
      if (d.authorizedQuantity < c.issuedQuantity) throw new UnprocessableEntityException({ code: 'BELOW_ISSUED', field: 'authorizedQuantity', message: `${c.issuedQuantity} shares are already issued. The authorised number cannot be lower.` });
      if (toSen(d.pricePerShare) !== toSen(rm(c.pricePerShare))) throw new BadRequestException({ code: 'USE_PRICE_CHANGE', field: 'pricePerShare', message: 'Change the price with "Change price", so the reason is recorded.' });
      const u = await tx.shareCategory.update({ where: { id }, data: { name: d.name, rights: d.rights, authorizedQuantity: d.authorizedQuantity, minQuantity: d.minQuantity, maxPerInvestor: d.maxPerInvestor ?? null, active: d.active } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'SHARE_CLASS_UPDATED', recordType: 'ShareCategory', recordId: id, ipAddress: ip }, tx);
      return this.catView(u);
    });
  }

  async changePrice(id: string, d: SharePriceDto, a: Actor, ip?: string) {
    if (toSen(d.price) <= 0n) throw new BadRequestException({ code: 'VALIDATION', field: 'price', message: 'The price must be more than zero.' });
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.shareCategory.findUnique({ where: { id } });
      if (!c) throw new NotFoundException();
      await tx.sharePriceHistory.create({ data: { categoryId: id, price: d.price } });
      const u = await tx.shareCategory.update({ where: { id }, data: { pricePerShare: d.price } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'SHARE_PRICE_CHANGED', recordType: 'ShareCategory', recordId: id, oldValue: { price: rm(c.pricePerShare) }, newValue: { price: d.price }, reason: d.reason, ipAddress: ip }, tx);
      return this.catView(u);
    });
  }

  // ───────── investor orders ─────────
  private orderView(o: { id: string; reference: string; quantity: number; price: unknown; total: unknown; status: string; reason: string | null; createdAt: Date; category?: { name: string } }) {
    return { id: o.id, reference: o.reference, shareClass: o.category?.name, quantity: o.quantity, pricePerShare: rm(o.price as never), total: rm(o.total as never), status: o.status, reason: o.reason, createdAt: o.createdAt };
  }

  async createOrder(userId: string, dto: CreateShareOrderDto) {
    await this.assertOpen();
    if (!dto.acceptTerms) throw new BadRequestException({ code: 'TERMS_REQUIRED', field: 'acceptTerms', message: 'Please accept the share terms to continue.' });
    const investor = await this.access.investorForMoney(userId);
    const terms = await this.settings.get('shares.terms');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ShareCategory" WHERE id = ${dto.categoryId} FOR UPDATE`;
      const c = await tx.shareCategory.findUnique({ where: { id: dto.categoryId } });
      if (!c || !c.active) throw new NotFoundException({ code: 'NOT_FOUND', message: 'This share class is not available.' });
      if (dto.quantity < c.minQuantity) throw new UnprocessableEntityException({ code: 'QUANTITY_TOO_SMALL', message: `The smallest order is ${c.minQuantity} shares.` });
      const [pend, mine, myPend] = await Promise.all([
        tx.shareOrder.aggregate({ where: { categoryId: c.id, status: { in: [...PENDING] } }, _sum: { quantity: true } }),
        tx.shareholding.findUnique({ where: { investorId_categoryId: { investorId: investor.id, categoryId: c.id } } }),
        tx.shareOrder.aggregate({ where: { categoryId: c.id, investorId: investor.id, status: { in: [...PENDING] } }, _sum: { quantity: true } }),
      ]);
      const free = c.authorizedQuantity - c.issuedQuantity - (pend._sum.quantity ?? 0);
      if (dto.quantity > free) throw new UnprocessableEntityException({ code: 'NOT_ENOUGH_SHARES', message: free > 0 ? `Only ${free} shares are left.` : 'No shares are left in this class.' });
      const held = (mine?.quantity ?? 0) + (myPend._sum.quantity ?? 0);
      if (c.maxPerInvestor && held + dto.quantity > c.maxPerInvestor) throw new UnprocessableEntityException({ code: 'INVESTOR_LIMIT', message: `One person can hold at most ${c.maxPerInvestor} shares of this class.` });

      const price = toSen(rm(c.pricePerShare));
      const total = price * BigInt(dto.quantity);
      const reference = await this.refs.next('SHO', tx);
      const o = await tx.shareOrder.create({
        data: {
          reference, investorId: investor.id, categoryId: c.id, quantity: dto.quantity, price: fromSen(price), total: fromSen(total), status: 'UNDER_REVIEW',
          acceptedAt: new Date(), acceptedTerms: { terms, rights: c.rights, className: c.name, pricePerShare: rm(c.pricePerShare) },
        },
        include: { category: true },
      });
      // The money is set aside at once so it cannot be spent twice.
      await this.ledger.post({
        type: 'RESERVE', idempotencyKey: `share-reserve:${o.id}`, description: `Share order ${reference}`, linkedType: 'SHARE_ORDER', linkedId: o.id, createdById: userId,
        moves: [{ from: { type: 'INVESTOR_AVAILABLE', userId }, to: { type: 'INVESTOR_RESERVED', userId }, amount: total }],
      }, tx);
      await tx.statusHistory.create({ data: { entityType: 'SHARE_ORDER', entityId: o.id, toStatus: 'UNDER_REVIEW', actorId: userId } });
      return this.orderView(o);
    });
  }

  async myOrders(userId: string) {
    const inv = await this.access.investorOf(userId);
    const rows = await this.prisma.shareOrder.findMany({ where: { investorId: inv.id }, orderBy: { createdAt: 'desc' }, take: 100, include: { category: true } });
    return rows.map((o) => this.orderView(o));
  }

  async myHoldings(userId: string) {
    const inv = await this.access.investorOf(userId);
    const [rows, reg] = await Promise.all([
      this.prisma.shareholding.findMany({ where: { investorId: inv.id, quantity: { gt: 0 } }, include: { category: true } }),
      this.prisma.shareRegisterEntry.findMany({ where: { investorId: inv.id }, orderBy: { createdAt: 'desc' }, include: { category: true } }),
    ]);
    return {
      holdings: rows.map((h) => ({ shareClass: h.category.name, quantity: h.quantity, percentOfIssued: h.category.issuedQuantity ? Number(((h.quantity / h.category.issuedQuantity) * 100).toFixed(2)) : 0, pricePerShare: rm(h.category.pricePerShare), value: fromSen(toSen(rm(h.category.pricePerShare)) * BigInt(h.quantity)) })),
      certificates: reg.map((r) => ({ certificateNo: r.certificateNo, shareClass: r.category.name, quantity: r.quantity, pricePerShare: rm(r.pricePerShare), issuedOn: day(r.createdAt) })),
    };
  }

  // ───────── decisions ─────────
  private async release(id: string, to: 'CANCELLED' | 'REJECTED', note: string | null, a: Actor, allowed: string[], ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const o = await tx.shareOrder.findUnique({ where: { id }, include: { investor: true } });
      if (!o) throw new NotFoundException();
      const c = await tx.shareOrder.updateMany({ where: { id, status: { in: allowed as never } }, data: { status: to, reason: note, reviewerId: a.role === 'INVESTOR' ? undefined : a.id, decidedAt: new Date() } });
      if (c.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This order cannot be changed any more.' });
      await this.ledger.post({
        type: 'RELEASE', idempotencyKey: `share-release:${id}`, description: `Share order ${o.reference} ${to.toLowerCase()}`, linkedType: 'SHARE_ORDER', linkedId: id, createdById: a.id,
        moves: [{ from: { type: 'INVESTOR_RESERVED', userId: o.investor.userId }, to: { type: 'INVESTOR_AVAILABLE', userId: o.investor.userId }, amount: toSen(rm(o.total)) }],
      }, tx);
      await tx.statusHistory.create({ data: { entityType: 'SHARE_ORDER', entityId: id, fromStatus: o.status, toStatus: to, actorId: a.id, reason: note } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: `SHARE_ORDER_${to}`, recordType: 'ShareOrder', recordId: id, reason: note ?? undefined, ipAddress: ip }, tx);
      if (a.role !== 'INVESTOR') await this.notes.notify({ userId: o.investor.userId, type: 'INVESTMENT', title: 'Share order not accepted', message: `Your share order ${o.reference} was not accepted: ${note}. The money is back in your wallet.`, link: '/investor/shares' }, tx);
      return { ok: true };
    });
  }

  cancel(userId: string, id: string) {
    return this.prisma.investor.findUniqueOrThrow({ where: { userId } }).then(async (inv) => {
      const o = await this.prisma.shareOrder.findFirst({ where: { id, investorId: inv.id } });
      if (!o) throw new NotFoundException();
      return this.release(id, 'CANCELLED', 'Cancelled by investor', { id: userId, role: 'INVESTOR' }, ['UNDER_REVIEW']);
    });
  }

  reject(id: string, note: string | undefined, a: Actor, ip?: string) {
    if (!note || note.trim().length < 3) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'note', message: 'Please give a reason. The investor will see it.' });
    return this.release(id, 'REJECTED', note, a, ['UNDER_REVIEW'], ip);
  }

  /** Allot: the investor's money becomes the company's, the shares go on the register with a certificate number. */
  async approve(id: string, a: Actor, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const pre = await tx.shareOrder.findUnique({ where: { id } });
      if (!pre) throw new NotFoundException();
      await tx.$queryRaw`SELECT id FROM "ShareCategory" WHERE id = ${pre.categoryId} FOR UPDATE`;
      const o = await tx.shareOrder.findUniqueOrThrow({ where: { id }, include: { investor: true, category: true } });
      if (o.status === 'ALLOTTED') return { ok: true, alreadyAllotted: true };
      const c = await tx.shareOrder.updateMany({ where: { id, status: 'UNDER_REVIEW' }, data: { status: 'ALLOTTED', reviewerId: a.id, decidedAt: new Date() } });
      if (c.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'Only an order that is under review can be approved.' });
      if (o.category.issuedQuantity + o.quantity > o.category.authorizedQuantity) throw new UnprocessableEntityException({ code: 'NOT_ENOUGH_SHARES', message: 'There are not enough authorised shares left for this order.' });

      await tx.shareCategory.update({ where: { id: o.categoryId }, data: { issuedQuantity: { increment: o.quantity } } });
      await tx.shareholding.upsert({
        where: { investorId_categoryId: { investorId: o.investorId, categoryId: o.categoryId } },
        update: { quantity: { increment: o.quantity } }, create: { investorId: o.investorId, categoryId: o.categoryId, quantity: o.quantity },
      });
      await tx.shareRegisterEntry.create({ data: { certificateNo: `CERT-${o.reference}`, categoryId: o.categoryId, investorId: o.investorId, type: 'ISSUE', quantity: o.quantity, pricePerShare: o.price, orderId: o.id } });

      const total = toSen(rm(o.total));
      await this.ledger.post({
        type: 'SHARE_ISSUED', idempotencyKey: `share-allot:${id}`, description: `Shares ${o.reference}`, linkedType: 'SHARE_ORDER', linkedId: id, createdById: a.id,
        moves: [
          { from: { type: 'INVESTOR_RESERVED', userId: o.investor.userId }, to: EQUITY, amount: total },
          { from: BANK, to: COMPANY, amount: total },
        ],
      }, tx);
      await tx.statusHistory.create({ data: { entityType: 'SHARE_ORDER', entityId: id, fromStatus: 'UNDER_REVIEW', toStatus: 'ALLOTTED', actorId: a.id } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'SHARE_ORDER_ALLOTTED', recordType: 'ShareOrder', recordId: id, newValue: { quantity: o.quantity, total: rm(o.total) }, ipAddress: ip }, tx);
      await this.notes.notify({ userId: o.investor.userId, type: 'INVESTMENT', title: 'Shares allotted', message: `You now hold ${o.quantity} ${o.category.name} shares. Certificate CERT-${o.reference}.`, link: '/investor/shares' }, tx);
      return { ok: true, alreadyAllotted: false };
    });
  }

  // ───────── admin lists ─────────
  async adminOrders(status?: string) {
    const rows = await this.prisma.shareOrder.findMany({
      where: status ? { status: status as never } : { status: { in: [...PENDING] } }, orderBy: { createdAt: 'asc' }, take: 200,
      include: { category: true, investor: { select: { fullName: true, kycStatus: true } } },
    });
    return rows.map((o) => ({ ...this.orderView(o), investorName: o.investor.fullName, kycStatus: o.investor.kycStatus }));
  }

  async register() {
    const rows = await this.prisma.shareRegisterEntry.findMany({ orderBy: { createdAt: 'desc' }, take: 500, include: { category: true, investor: { select: { fullName: true } } } });
    return rows.map((r) => ({ certificateNo: r.certificateNo, shareClass: r.category.name, holder: r.investor.fullName, type: r.type, quantity: r.quantity, pricePerShare: rm(r.pricePerShare), date: day(r.createdAt) }));
  }

  async shareholders() {
    const rows = await this.prisma.shareholding.findMany({ where: { quantity: { gt: 0 } }, include: { category: true, investor: { select: { fullName: true } } }, orderBy: { quantity: 'desc' } });
    return rows.map((h) => ({ holder: h.investor.fullName, shareClass: h.category.name, quantity: h.quantity, percentOfIssued: h.category.issuedQuantity ? Number(((h.quantity / h.category.issuedQuantity) * 100).toFixed(2)) : 0 }));
  }
}
