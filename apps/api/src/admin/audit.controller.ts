import { Controller, Get, Query } from '@nestjs/common';
import { IsDateString, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { Prisma } from '../generated/prisma/client';
import { Roles } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

class AuditQuery {
  @IsOptional() @IsString() actorId?: string;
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
      actorId: q.actorId,
      action: q.action ? { contains: q.action, mode: 'insensitive' } : undefined,
      recordType: q.recordType,
      recordId: q.recordId,
      createdAt: { gte: q.from ? new Date(q.from) : undefined, lte: q.to ? new Date(q.to) : undefined },
    };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    ]);
    return { page, pageSize: take, total, rows };
  }
}
