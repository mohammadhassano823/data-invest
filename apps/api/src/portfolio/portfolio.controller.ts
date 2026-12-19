import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ClientIp, CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { AuditService } from '../common/services/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { PortfolioService } from './portfolio.service';
import { StatementService } from './statement.service';

function range(from?: string, to?: string) {
  const f = from ? new Date(from) : new Date(Date.now() - 30 * 86_400_000);
  const t = to ? new Date(to) : new Date();
  if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime())) throw new BadRequestException({ code: 'VALIDATION', message: 'Please choose a valid start and end time.' });
  if (f > t) throw new BadRequestException({ code: 'VALIDATION', message: 'The start must be before the end.' });
  if (t.getTime() - f.getTime() > 400 * 86_400_000) throw new BadRequestException({ code: 'VALIDATION', message: 'Please choose a period of up to 13 months.' });
  return { f, t };
}

@Controller('investor')
@Roles('INVESTOR')
export class InvestorPortfolioController {
  constructor(private readonly p: PortfolioService, private readonly st: StatementService, private readonly prisma: PrismaService, private readonly notes: NotificationsService, private readonly audit: AuditService) {}

  /** Live: refreshed by the website every few seconds. */
  @Get('portfolio')
  async portfolio(@CurrentUser() u: AuthUser) {
    const inv = await this.prisma.investor.findUniqueOrThrow({ where: { userId: u.id } });
    return { ...(await this.p.forInvestor(inv.id)), wallet: await this.p.wallet(u.id) };
  }

  @Get('statement')
  async statement(@CurrentUser() u: AuthUser, @Query('from') from: string | undefined, @Query('to') to: string | undefined, @Res() res: Response, @ClientIp() ip: string) {
    const { f, t } = range(from, to);
    const inv = await this.prisma.investor.findUniqueOrThrow({ where: { userId: u.id } });
    const r = await this.st.forInvestor(inv.id, f, t);
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'STATEMENT_DOWNLOADED', recordType: 'Investor', recordId: inv.id, newValue: { reference: r.reference, from: f.toISOString(), to: t.toISOString() }, ipAddress: ip });
    await this.notes.notify({ userId: u.id, type: 'SYSTEM', title: 'Statement created', message: `Your statement ${r.reference} was created and downloaded. If this was not you, please change your password and contact support.`, link: '/investor/portfolio' });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${r.fileName}"`, 'Cache-Control': 'no-store' }).send(r.pdf);
  }
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() u: AuthUser, @Query('unread') unreadOnly?: string, @Query('type') type?: string, @Query('page') page?: string) {
    const skip = (Math.max(1, Number(page) || 1) - 1) * 30;
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId: u.id, readAt: unreadOnly === '1' ? null : undefined, type: type ? (type as never) : undefined }, orderBy: { createdAt: 'desc' }, take: 30, skip }),
      this.prisma.notification.count({ where: { userId: u.id, readAt: null } }),
    ]);
    return { unread, items: items.map((n) => ({ id: n.id, type: n.type, title: n.title, message: n.message, link: n.link, read: !!n.readAt, createdAt: n.createdAt })) };
  }

  @Post('read-all') @HttpCode(200)
  async readAll(@CurrentUser() u: AuthUser) { await this.prisma.notification.updateMany({ where: { userId: u.id, readAt: null }, data: { readAt: new Date() } }); return { ok: true }; }

  @Post(':id/read') @HttpCode(200)
  async read(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.prisma.notification.updateMany({ where: { id, userId: u.id, readAt: null }, data: { readAt: new Date() } }); return { ok: true }; }
}

export { range };
