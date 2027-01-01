import { Injectable, Logger } from '@nestjs/common';

/**
 * Sends a text message (SMS) through Twilio when SMS_PROVIDER=twilio and the Twilio keys are set.
 * With no keys it does nothing, so the code still goes by email. The message text is never written to the log (it holds a code).
 */
@Injectable()
export class SmsService {
  private readonly log = new Logger(SmsService.name);

  get enabled() {
    return process.env.SMS_PROVIDER === 'twilio' && !!process.env.TWILIO_ACCOUNT_SID && !!process.env.TWILIO_AUTH_TOKEN && !!process.env.SMS_FROM;
  }

  async send(toPhone: string, text: string): Promise<boolean> {
    if (!this.enabled) return false;
    const sid = process.env.TWILIO_ACCOUNT_SID as string;
    try {
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: toPhone, From: process.env.SMS_FROM as string, Body: text }).toString(),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) { this.log.warn(`SMS was not accepted (HTTP ${res.status}).`); return false; }
      return true;
    } catch (err) {
      this.log.warn(`SMS failed: ${(err as Error).message}`);
      return false;
    }
  }
}
