import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** Defaults from section 11. The Super Admin can change them in Settings. */
export const SETTING_DEFAULTS = {
  'security.otpMinutes': 10,
  'security.otpMaxTries': 5,
  'security.otpResendSeconds': 60,
  'security.loginMaxTries': 5,
  'security.lockMinutes': 15,
  'security.sessionDays': 30,
  'security.adminIps': [] as string[],
  'money.unpaidExpiryHours': 48,
  /** Hour of the day (Malaysia time, 0-23) at which a daily plan opens and the previous one closes. Default 12 = noon. */
  'plans.dailyHour': 12,
  'money.withdrawalMin': '0.00',
  'money.withdrawalMax': '0.00',
  'money.withdrawalFee': '0.00',
  'money.withdrawalProcessingText': 'To be confirmed',
  'investments.coolingOffDays': 3,
  'support.complaintDays': 14,
  'commission.enabled': false,
  'commission.maxRatePercent': 25, // the highest percentage a commission rule may use; the Super Admin changes it on the Commission screen
  /** Client rule: nobody can register without a registration code from an approved agent. Changed by the developer only, not in the admin screen. */
  'registration.requireAgentCode': true,
  'shares.enabled': false,
  'shares.terms': 'DRAFT. The share terms must be replaced with the approved legal text before launch.',
  /** Developer only (not in the admin screen). When false, staff log in with email and password alone. Real-money mode stays closed while this is false. */
  'security.staffLoginOtp': true,
  'system.realMoneyMode': false,
  'system.maintenanceNotice': '',
  'system.minAppVersion': '0.0.0',
  'company.name': 'DataNexaPro',
  'company.logoKey': '',
  'company.address': '',
  'company.phone': '',
  'company.email': '',
  'company.officeHours': '',
  'company.mapLink': '',
  'company.registrationNumber': '',
  'company.licenceDetails': '',
  'company.mission': '',
  'business.activity': '',
  'business.type': '',
  'business.website': '',
  'business.location': '',
  'business.useOfFunds': '',
  'business.howProfitIsMade': '',
  'business.risks': '',
  'messages.emailFooter': 'This is an automatic message from DataNexaPro. Please do not reply to it.',
  'messages.otpSubject': 'Your DataNexaPro verification code',
  'messages.maintenanceTitle': 'Scheduled maintenance',
  'deposits.min': '0.00',
  'deposits.max': '0.00',
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
type Widen<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean : T;

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get<K extends SettingKey>(key: K): Promise<Widen<(typeof SETTING_DEFAULTS)[K]>> {
    const row = await this.prisma.setting.findUnique({ where: { key } });
    return (row ? row.value : SETTING_DEFAULTS[key]) as Widen<(typeof SETTING_DEFAULTS)[K]>;
  }

  async set(key: SettingKey, value: Prisma.InputJsonValue) {
    return this.prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }
}
