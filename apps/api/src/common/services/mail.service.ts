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

  /** Sends one email. Never logs the body (it can hold an OTP). Failed emails are retried by the queue worker. */
  async send(to: string, subject: string, text: string): Promise<boolean> {
    try {
      await this.transport.sendMail({ from: env.mailFrom, to, subject, text });
      return true;
    } catch (err) {
      this.log.warn(`Email to a user failed: ${(err as Error).message}`);
      return false;
    }
  }
}
