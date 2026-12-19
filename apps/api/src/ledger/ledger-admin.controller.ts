import { BadRequestException, Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { toSen } from '@datainvest/shared';
import { randomUUID } from 'node:crypto';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { ClientIp, CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { AuditService } from '../common/services/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from './ledger.service';

const TYPES = ['INVESTOR_MONEY_BANK', 'COMPANY_BANK', 'CAPITAL_IN_BUSINESS', 'INVESTOR_AVAILABLE', 'INVESTOR_RESERVED', 'INVESTOR_INVESTED', 'RETURN_POOL', 'AGENT_PAYABLE', 'COMMISSION_COST', 'FEE_INCOME', 'SHARE_MONEY', 'OWNER_MONEY'] as const;
const PER_USER = ['INVESTOR_AVAILABLE', 'INVESTOR_RESERVED', 'INVESTOR_INVESTED', 'AGENT_PAYABLE'];

class ListQ {
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() account?: string;
  @IsOptional() @IsString() investor?: string; // email
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsString() page?: string;
}
class CorrectionDto {
  @IsIn(TYPES as unknown as string[]) fromType!: (typeof TYPES)[number];
  @IsOptional() @IsUUID() fromUserId?: string;
  @IsIn(TYPES as unknown as string[]) toType!: (typeof TYPES)[number];
  @IsOptional() @IsUUID() toUserId?: string;
  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'Enter an amount like 10.00.' }) amount!: string;
  @IsString() @MinLength(10, { message: 'Please explain the correction (at least 10 characters).' }) @MaxLength(500) reason!: string;
}
class ReverseDto { @IsString() @MinLength(10, { message: 'Please explain the reversal (at least 10 characters).' }) @MaxLength(500) reason!: string; }

/** Money Records: every journal entry, with corrections and reversals (PDF 8.4). Nothing here edits history. */
@Controller('admin/ledger')
@Roles('SUPER_ADMIN')
export class LedgerAdminController {
  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly audit: AuditService) {}

  private async rows(q: ListQ, take: number, skip = 0) {
    const user = q.investor ? await this.prisma.user.findFirst({ where: { email: q.investor.toLowerCase() }, select: { id: true } }) : null;
    if (q.investor && !user) return [];
    const j = await this.prisma.journalEntry.findMany({
      where: {
        type: q.type as never,
        createdAt: { gte: q.from ? new Date(q.from) : undefined, lt: q.to ? new Date(new Date(q.to).getTime() + 86_400_000) : undefined },
        lines: q.account || user ? { some: { account: { type: q.account as never, userId: user?.id } } } : undefined,
      },
      orderBy: { createdAt: 'desc' }, take, skip,
      include: { lines: { include: { account: { include: { user: { select: { email: true } } } } } }, reversedBy: { select: { reference: true } } },
    });
    const staff = await this.prisma.user.findMany({ where: { id: { in: j.map((x) => x.createdById).filter((x): x is string => !!x) } }, select: { id: true, email: true } });
    return j.map((e) => {
      const debit = e.lines.filter((l) => l.direction === 'DEBIT'); const credit = e.lines.filter((l) => l.direction === 'CREDIT');
      const label = (l: (typeof e.lines)[number]) => `${l.account.type.replace(/_/g, ' ').toLowerCase()}${l.account.user ? ` (${l.account.user.email})` : ''}`;
      const total = debit.reduce((s, l) => s + toSen(l.amount.toString()), 0n);
      return {
        id: e.id, reference: e.reference, date: e.createdAt, type: e.type, description: e.description, reason: e.reason, linkedType: e.linkedType, linkedId: e.linkedId,
        from: [...new Set(debit.map(label))].join(', '), to: [...new Set(credit.map(label))].join(', '), amount: (Number(total) / 100).toFixed(2),
        createdBy: staff.find((s) => s.id === e.createdById)?.email ?? 'system', reversedBy: e.reversedBy?.reference ?? null, isReversal: e.type === 'REVERSAL',
      };
    });
  }

  @Get() async list(@Query() q: ListQ) { const page = Math.max(1, Number(q.page) || 1); return { page, rows: await this.rows(q, 20, (page - 1) * 20) }; }

  @Get('export.csv') @Header('Cache-Control', 'private, no-store') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="money-records.csv"')
  async csv(@Query() q: ListQ) {
    const esc = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = await this.rows(q, 5000);
    return ['Date,Reference,Type,From,To,Amount (RM),Linked,Created by,Reversed by,Reason', ...rows.map((r) => [r.date.toISOString(), r.reference, r.type, r.from, r.to, r.amount, `${r.linkedType ?? ''} ${r.linkedId ?? ''}`.trim(), r.createdBy, r.reversedBy ?? '', r.reason ?? ''].map(esc).join(','))].join('\n');
  }

  /** A manual correction needs a reason and can never add money to the return pool (PDF section 6). */
  @Post('correction') @HttpCode(200)
  async correction(@Body() d: CorrectionDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    if (d.toType === 'RETURN_POOL') throw new BadRequestException({ code: 'NOT_ALLOWED', field: 'toType', message: 'A correction can never add money to the return pool. Real profit must be recorded with proof.' });
    if (d.fromType === d.toType && (d.fromUserId ?? null) === (d.toUserId ?? null)) throw new BadRequestException({ code: 'VALIDATION', field: 'toType', message: 'Choose two different accounts.' });
    if (d.fromType === 'INVESTOR_MONEY_BANK' && d.toType === 'COMPANY_BANK') throw new BadRequestException({ code: 'NOT_ALLOWED', field: 'toType', message: 'Only fee income and share money may move from the investor money bank to the company bank. Use the withdrawal and share screens for those.' });
    for (const [t, id, f] of [[d.fromType, d.fromUserId, 'fromUserId'], [d.toType, d.toUserId, 'toUserId']] as const) {
      if (PER_USER.includes(t) && !id) throw new BadRequestException({ code: 'VALIDATION', field: f, message: 'Choose the person for this account.' });
      if (!PER_USER.includes(t) && id) throw new BadRequestException({ code: 'VALIDATION', field: f, message: 'This account does not belong to one person.' });
    }
    const entry = await this.ledger.post({
      type: 'CORRECTION', idempotencyKey: `correction:${randomUUID()}`, description: 'Manual correction', reason: d.reason, createdById: u.id,
      moves: [{ from: { type: d.fromType, userId: d.fromUserId }, to: { type: d.toType, userId: d.toUserId }, amount: toSen(d.amount) }],
    });
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'LEDGER_CORRECTION', recordType: 'JournalEntry', recordId: entry.id, newValue: { from: d.fromType, to: d.toType, amount: d.amount }, reason: d.reason, ipAddress: ip });
    return { ok: true, reference: entry.reference };
  }

  @Post(':id/reverse') @HttpCode(200)
  async reverse(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReverseDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const entry = await this.ledger.reverse(id, d.reason, u.id);
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'LEDGER_REVERSED', recordType: 'JournalEntry', recordId: id, reason: d.reason, ipAddress: ip });
    return { ok: true, reference: entry.reference };
  }
}
