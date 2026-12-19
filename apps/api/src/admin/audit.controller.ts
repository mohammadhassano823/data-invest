import { Controller, Get, Header, Query } from '@nestjs/common';
import { IsDateString, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { Prisma } from '../generated/prisma/client';
import { Roles } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

class AuditQuery {
  @IsOptional() @IsString() actorId?: string;
  @IsOptional() @IsString() actor?: string; // part of an email
  @IsOptional() @IsString() action?: string;
  @IsOptional() @IsString() recordType?: string;
  @IsOptional() @IsString() recordId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

/** Super Admin can search the audit log. There is no edit or delete route. */
@Controller('admin/audit-logs')
@Roles('SUPER_ADMIN')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: AuditQuery) {
    const page = q.page ?? 1;
    const take = q.pageSize ?? 20;
    const where: Prisma.AuditLogWhereInput = {
      actorId: await this.actor(q),
      action: q.action ? { contains: q.action, mode: 'insensitive' } : undefined,
      recordType: q.recordType,
      recordId: q.recordId,
      createdAt: { gte: q.from ? new Date(q.from) : undefined, lte: q.to ? new Date(q.to) : undefined },
    };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    ]);
    return { page, pageSize: take, total, rows: await this.withPeople(rows) };
  }

  private async actor(q: AuditQuery): Promise<string | { in: string[] } | undefined> {
    if (q.actorId) return q.actorId;
    if (!q.actor) return undefined;
    const u = await this.prisma.user.findMany({ where: { email: { contains: q.actor, mode: 'insensitive' } }, select: { id: true }, take: 50 });
    return { in: u.map((x) => x.id) };
  }

  private async withPeople<T extends { actorId: string | null }>(rows: T[]) {
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.actorId).filter((x): x is string => !!x) } }, select: { id: true, email: true } });
    return rows.map((r) => ({ ...r, actorEmail: users.find((u) => u.id === r.actorId)?.email ?? (r.actorId ? 'unknown' : 'system') }));
  }

  /** CSV of the same search. There is still no edit or delete route. */
  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="audit-log.csv"') @Header('Cache-Control', 'private, no-store')
  async export(@Query() q: AuditQuery) {
    const where: Prisma.AuditLogWhereInput = {
      actorId: await this.actor(q), action: q.action ? { contains: q.action, mode: 'insensitive' } : undefined, recordType: q.recordType, recordId: q.recordId,
      createdAt: { gte: q.from ? new Date(q.from) : undefined, lte: q.to ? new Date(q.to) : undefined },
    };
    const rows = await this.withPeople(await this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: 20000 }));
    const esc = (v: unknown) => { let t = String(v ?? ''); if (/^[=+\-@]/.test(t)) t = `'${t}`; return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    return ['Time,Person,Action,Record type,Record,Reason,IP address,Old value,New value', ...rows.map((r) => [r.createdAt.toISOString(), r.actorEmail, r.action, r.recordType, r.recordId, r.reason, r.ipAddress, JSON.stringify(r.oldValue ?? ''), JSON.stringify(r.newValue ?? '')].map(esc).join(','))].join('\n');
  }
}
