import { Injectable } from '@nestjs/common';
import { todayMY } from '@datainvest/shared';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type RefPrefix = 'DEP' | 'WDR' | 'INV' | 'RET' | 'PRF' | 'JRN' | 'COM' | 'SHO' | 'TKT' | 'CAP' | 'BIZ';

/** Unique, readable reference showing type and date, e.g. DEP-20261215-000123. */
@Injectable()
export class ReferenceService {
  constructor(private readonly prisma: PrismaService) {}

  async next(prefix: RefPrefix, tx?: Prisma.TransactionClient): Promise<string> {
    const db = tx ?? this.prisma;
    const day = todayMY().replace(/-/g, '');
    const row = await db.referenceCounter.upsert({
      where: { prefix_day: { prefix, day } },
      update: { last: { increment: 1 } },
      create: { prefix, day, last: 1 },
    });
    return `${prefix}-${day}-${String(row.last).padStart(6, '0')}`;
  }
}
