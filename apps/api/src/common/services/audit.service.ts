import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { Role } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuditEntry {
  actorId?: string | null;
  actorRole?: Role | null;
  action: string;
  recordType?: string;
  recordId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string;
  ipAddress?: string;
}

/** Append-only audit trail (rules 3 and 10). There is deliberately no update or delete method. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  private json(v: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
    if (v === undefined || v === null) return Prisma.JsonNull;
    return JSON.parse(JSON.stringify(v, (_k, val) => (typeof val === 'bigint' ? val.toString() : val))) as Prisma.InputJsonValue;
  }

  async log(e: AuditEntry, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    await db.auditLog.create({
      data: {
        actorId: e.actorId ?? null,
        actorRole: e.actorRole ?? null,
        action: e.action,
        recordType: e.recordType,
        recordId: e.recordId,
        oldValue: this.json(e.oldValue),
        newValue: this.json(e.newValue),
        reason: e.reason,
        ipAddress: e.ipAddress,
      },
    });
  }
}
