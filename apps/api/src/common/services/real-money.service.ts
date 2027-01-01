import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from './settings.service';

/**
 * Rule 9: real-money features stay off until all legal documents are approved
 * and the developer switches the mode on after receiving written legal proof.
 */
@Injectable()
export class RealMoneyService {
  constructor(private readonly settings: SettingsService, private readonly prisma: PrismaService) {}

  async status() {
    const switchedOn = (await this.settings.get('system.realMoneyMode')) === true;
    const staffOtpOn = (await this.settings.get('security.staffLoginOtp')) !== false;
    const today = new Date();
    const docs = await this.prisma.complianceDocument.findMany({ orderBy: { createdAt: 'desc' } });
    const latestByType = new Map<string, (typeof docs)[number]>();
    for (const d of docs) if (!latestByType.has(d.type)) latestByType.set(d.type, d);
    const required = REQUIRED_COMPLIANCE_TYPES;
    const missing = required.filter((t) => {
      const d = latestByType.get(t);
      return !d || d.status !== 'APPROVED' || (d.expiresOn !== null && d.expiresOn < today);
    });
    return { switchedOn, missing, staffOtpOn, testMode: env.testMode, open: env.testMode || (switchedOn && missing.length === 0 && staffOtpOn) };
  }

  /** New deposits, investments and withdrawals call this first. */
  async assertOpen() {
    const s = await this.status();
    if (!s.open) {
      throw new ServiceUnavailableException({ code: 'REAL_MONEY_OFF', message: 'This service is not open yet. Please check back soon.' });
    }
  }
}

export const REQUIRED_COMPLIANCE_TYPES = [
  'COMPANY_REGISTRATION',
  'LEGAL_OPINION',
  'LICENCE_OR_EXEMPTION',
  'PROFIT_SOURCE_EXPLANATION',
  'INVESTOR_AGREEMENT',
  'KYC_AML_PROCEDURE',
  'COMPANY_BANK_ACCOUNT',
] as const;
