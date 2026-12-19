import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RealMoneyService } from './real-money.service';

/** Section 3: who may create a money request. */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService, private readonly realMoney: RealMoneyService) {}

  /** Returns the investor. Needs an active account, verified email and approved KYC, and real-money mode open. */
  async investorForMoney(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { investor: true } });
    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException({ code: 'ACCOUNT_SUSPENDED', message: 'Your account is suspended. You can view your records but cannot make new requests.' });
    }
    if (!user.emailVerifiedAt) throw new ForbiddenException({ code: 'EMAIL_NOT_VERIFIED', message: 'Please verify your email first.' });
    if (!user.investor) throw new ForbiddenException();
    if (user.investor.kycStatus !== 'APPROVED') {
      throw new ForbiddenException({ code: 'KYC_REQUIRED', message: 'Please complete identity verification (KYC) first.' });
    }
    await this.realMoney.assertOpen();
    const pending = await this.legalPending(userId);
    if (pending.length) {
      throw new ForbiddenException({ code: 'LEGAL_REACCEPT', message: 'Our legal documents were updated. Please read and accept the new versions before making a request.', documents: pending });
    }
    return user.investor;
  }

  /** Viewing needs no KYC. */
  async investorOf(userId: string) {
    return this.prisma.investor.findUniqueOrThrow({ where: { userId } });
  }

  /** Documents the user accepted before, where a newer published version now exists (PDF 7.1). */
  async legalPending(userId: string) {
    const out: { id: string; type: string; version: number; title: string }[] = [];
    for (const type of ['TERMS', 'PRIVACY', 'RISK_DISCLOSURE'] as const) {
      const latest = await this.prisma.legalDocument.findFirst({ where: { type, status: 'PUBLISHED' }, orderBy: { version: 'desc' } });
      if (!latest) continue;
      const mine = await this.prisma.consent.findMany({ where: { userId, document: { type } }, include: { document: { select: { version: true } } } });
      if (mine.length === 0) continue; // never accepted this type (legacy account)
      if (!mine.some((c) => c.document.version >= latest.version)) out.push({ id: latest.id, type, version: latest.version, title: latest.title });
    }
    return out;
  }
}
