import { renderEmail } from '../email-template';
import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { env } from '../../config/env';

@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);
  private readonly transport: Transporter = createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpPort === 465,
    auth: env.smtpUser ? { user: env.smtpUser, pass: env.smtpPass } : undefined,
  });

  /** Sends one email. Never logs the body (it can hold an OTP), except in the developer TEST_MODE. Failed emails are retried by the queue worker. */
  async send(to: string, subject: string, text: string, replyTo?: string): Promise<boolean> {
    try {
      await this.transport.sendMail({ from: env.mailFrom, to, subject, text, html: renderEmail(subject, text), ...(replyTo ? { replyTo } : {}) });
      return true;
    } catch (err) {
      this.log.warn(`Email to a user failed: ${(err as Error).message}`);
      // Developer shortcut only (TEST_MODE is impossible in production): show the mail so a code can be read without an email server.
      if (env.testMode) this.log.warn(`[DEV MAIL] to=${to} | ${subject} | ${text}`);
      return false;
    }
  }
}
