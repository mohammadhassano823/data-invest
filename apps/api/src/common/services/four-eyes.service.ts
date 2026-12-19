import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';

/** Two people for money steps: the admin who approved cannot also be the one who pays out, once a second admin exists. */
@Injectable()
export class FourEyesService {
  constructor(private readonly prisma: PrismaService) {}

  async assertDifferent(approverId: string | null | undefined, actorId: string, tx?: { user: PrismaService['user'] }) {
    if (!approverId || approverId !== actorId || env.testMode) return;
    const db = tx ?? this.prisma;
    const others = await db.user.count({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE', id: { not: actorId } } });
    if (others > 0) throw new UnprocessableEntityException({ code: 'FOUR_EYES', message: 'A different admin must complete this step, because you approved it. Two people must agree on every payout.' });
  }
}
