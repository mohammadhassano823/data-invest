import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { OtpPurpose } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from './crypto.service';
import { MailService } from './mail.service';
import { SettingsService } from './settings.service';
import { SmsService } from './sms.service';

const PURPOSE_TEXT: Record<OtpPurpose, string> = {
  EMAIL_VERIFY: 'verify your email address',
  LOGIN: 'sign in',
  PASSWORD_RESET: 'reset your password',
  BANK_ACCOUNT: 'add a bank account',
  WITHDRAWAL: 'confirm your withdrawal',
};

/** 6 digits, valid 10 minutes, 5 tries, one resend a minute (section 11). */
@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly mail: MailService,
    private readonly settings: SettingsService,
    private readonly sms: SmsService,
  ) {}

  async issue(params: { purpose: OtpPurpose; email: string; userId?: string }) {
    const email = params.email.toLowerCase();
    const resendSeconds = await this.settings.get('security.otpResendSeconds');
    const minutes = await this.settings.get('security.otpMinutes');

    const last = await this.prisma.otpCode.findFirst({
      where: { email, purpose: params.purpose },
      orderBy: { createdAt: 'desc' },
    });
    if (last) {
      const wait = Math.ceil((last.createdAt.getTime() + resendSeconds * 1000 - Date.now()) / 1000);
      if (wait > 0) {
        throw new HttpException(
          { code: 'OTP_RESEND_WAIT', message: `Please wait ${wait} seconds before asking for a new code.`, retryAfterSeconds: wait },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    // Only the newest code works.
    await this.prisma.otpCode.updateMany({
      where: { email, purpose: params.purpose, usedAt: null },
      data: { usedAt: new Date() },
    });

    const code = this.crypto.otp(6);
    await this.prisma.otpCode.create({
      data: {
        email,
        userId: params.userId,
        purpose: params.purpose,
        codeHash: this.crypto.sha256(`${email}:${params.purpose}:${code}`),
        expiresAt: new Date(Date.now() + minutes * 60_000),
      },
    });

    await this.mail.send(
      email,
      await this.settings.get('messages.otpSubject'),
      `Your code to ${PURPOSE_TEXT[params.purpose]} is ${code}. It is valid for ${minutes} minutes. Never share this code with anyone.`,
    );
    // The same code also goes to the phone number on the account (when an SMS service is set up).
    if (params.userId && this.sms.enabled) {
      const u = await this.prisma.user.findUnique({ where: { id: params.userId }, select: { phone: true } });
      if (u?.phone) void this.sms.send(u.phone, `DataNexaPro: your code to ${PURPOSE_TEXT[params.purpose]} is ${code}. Valid ${minutes} minutes. Never share it.`);
    }
    return { resendAfterSeconds: resendSeconds, validMinutes: minutes };
  }

  /** Returns normally only when the code is right. Throws with tries left otherwise. */
  async verify(params: { purpose: OtpPurpose; email: string; code: string }): Promise<{ userId: string | null }> {
    const email = params.email.toLowerCase();
    const maxTries = await this.settings.get('security.otpMaxTries');
    const row = await this.prisma.otpCode.findFirst({
      where: { email, purpose: params.purpose, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    const fail = (left?: number): never => {
      throw new BadRequestException({
        code: 'OTP_INVALID',
        message:
          left !== undefined && left > 0
            ? `That code is not correct. You have ${left} ${left === 1 ? 'try' : 'tries'} left.`
            : 'That code is wrong or has expired. Please ask for a new code.',
        triesLeft: left ?? 0,
      });
    };

    if (!row || row.expiresAt.getTime() < Date.now() || row.attempts >= maxTries) return fail();

    const ok = this.crypto.safeEqual(row.codeHash, this.crypto.sha256(`${email}:${params.purpose}:${params.code}`));
    if (!ok) {
      const updated = await this.prisma.otpCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
      return fail(Math.max(0, maxTries - updated.attempts));
    }
    await this.prisma.otpCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    return { userId: row.userId };
  }
}
