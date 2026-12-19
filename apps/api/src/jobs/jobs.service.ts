import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { todayMY } from '@datainvest/shared';
import { env } from '../config/env';
import { ContentService } from '../content/content.service';
import { InvestmentsService } from '../investments/investments.service';
import { MailService } from '../common/services/mail.service';
import { SettingsService } from '../common/services/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

const TZ = { timeZone: 'Asia/Kuala_Lumpur' };
const MAX_TRIES = 5;
const addDays = (iso: string, n: number) => new Date(new Date(iso).getTime() + n * 86_400_000);
const off = () => process.env.NODE_ENV === 'test';

/**
 * Section 10: every automatic task. Each one is safe to run twice (it only changes rows that still need it),
 * and each looks at "everything still outstanding", so a server that was down catches up on the next run.
 */
@Injectable()
export class JobsService {
  private readonly log = new Logger('Jobs');
  constructor(
    private readonly prisma: PrismaService, private readonly mail: MailService, private readonly notes: NotificationsService, private readonly settings: SettingsService,
    private readonly content: ContentService, private readonly inv: InvestmentsService,
  ) {}

  // ───────── every minute ─────────
  @Cron('* * * * *', TZ) async everyMinute() { if (off()) return; await this.safe('plans', () => this.openAndClosePlans()); await this.safe('announcements', () => this.content.dueAnnouncements()); await this.safe('deliveries', () => this.sendDeliveries()); }
  // ───────── every 10 minutes ─────────
  @Cron('*/10 * * * *', TZ) async every10() { if (off()) return; await this.safe('unpaid', () => this.cancelUnpaid()); }
  // ───────── daily ─────────
  @Cron('10 0 * * *', TZ) async midnight() {
    if (off()) return;
    await this.safe('daily', async () => { const r = await this.inv.runDaily(); await this.alertDueReturns(r.returnsNowDue); return r; });
    await this.safe('compliance', () => this.content.checkComplianceExpiry());
    await this.safe('cleanup', () => this.cleanup());
  }
  @Cron('0 9 * * *', TZ) async morning() { if (off()) return; await this.safe('reminders', () => this.maturityReminders()); }

  private async safe<T>(name: string, fn: () => Promise<T>) {
    try { const r = await fn(); if (r && typeof r === 'object' && Object.values(r as object).some((v) => typeof v === 'number' && v > 0)) this.log.log(`${name}: ${JSON.stringify(r)}`); return r; }
    catch (e) { this.log.error(`${name} failed: ${(e as Error).message}`); return null; }
  }

  /** Open scheduled plans when their opening time comes, and close plans whose closing time has passed. */
  async openAndClosePlans() {
    const now = new Date();
    const scheduled = await this.prisma.plan.findMany({ where: { status: 'SCHEDULED', currentVersion: { opensAt: { lte: now } } }, select: { id: true } });
    let opened = 0;
    for (const p of scheduled) opened += (await this.prisma.plan.updateMany({ where: { id: p.id, status: 'SCHEDULED' }, data: { status: 'ACTIVE' } })).count;
    const ended = await this.prisma.plan.findMany({ where: { status: { in: ['ACTIVE', 'SCHEDULED', 'PAUSED'] }, currentVersion: { closesAt: { lte: now } } }, select: { id: true } });
    let closed = 0;
    for (const p of ended) closed += (await this.prisma.plan.updateMany({ where: { id: p.id, status: { not: 'CLOSED' } }, data: { status: 'CLOSED' } })).count;
    return { opened, closed };
  }

  /** A deposit request nobody paid for expires (default 48 hours). */
  async cancelUnpaid(now = new Date()) {
    const hours = await this.settings.get('money.unpaidExpiryHours');
    const cutoff = new Date(now.getTime() - hours * 3_600_000);
    const stale = await this.prisma.deposit.findMany({ where: { status: 'PENDING', receiptKey: null, createdAt: { lt: cutoff } }, select: { id: true, investor: { select: { userId: true } }, reference: true } });
    let cancelled = 0;
    for (const d of stale) {
      const done = await this.prisma.$transaction(async (tx) => {
        const r = await tx.deposit.updateMany({ where: { id: d.id, status: 'PENDING', receiptKey: null }, data: { status: 'CANCELLED', decisionNote: 'Expired: no payment was received in time.' } });
        if (!r.count) return false;
        await tx.statusHistory.create({ data: { entityType: 'DEPOSIT', entityId: d.id, fromStatus: 'PENDING', toStatus: 'CANCELLED', reason: 'Expired: no payment received in time' } });
        await this.notes.notify({ userId: d.investor.userId, type: 'DEPOSIT', title: 'Deposit request expired', message: `Deposit ${d.reference} expired because no receipt was sent in ${hours} hours. You can make a new request any time.`, link: '/investor/deposit' }, tx);
        return true;
      });
      if (done) cancelled++;
    }
    return { cancelled };
  }

  /** Tell the admin when returns became due. */
  async alertDueReturns(count: number) {
    if (!count) return;
    const admins = await this.prisma.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } });
    for (const a of admins) await this.notes.notify({ userId: a.id, type: 'RETURN', title: 'Returns are due', message: `${count} return payment(s) became due today. Check that real profit has been recorded for them.`, link: '/admin/profit' });
  }

  /** 9 am: reminders 3 days before and on the day of maturity. Sent once per investment and day. */
  async maturityReminders(today = todayMY()) {
    let sent = 0;
    for (const [offset, when] of [[0, 'today'], [3, 'in 3 days']] as const) {
      const date = addDays(today, offset);
      const list = await this.prisma.investment.findMany({ where: { status: 'ACTIVE', maturityDate: date }, include: { investor: { select: { userId: true } } } });
      for (const i of list) {
        const link = `/investor/investments?id=${i.id}&reminder=${offset}`;
        if (await this.prisma.notification.findFirst({ where: { userId: i.investor.userId, link } })) continue;
        await this.notes.notify({ userId: i.investor.userId, type: 'INVESTMENT', title: 'Your investment matures soon', message: `Investment ${i.reference} matures ${when}.`, link, push: true });
        sent++;
      }
    }
    return { sent };
  }

  /** Expired codes and old sessions are deleted; old finished mail records are trimmed. */
  async cleanup(now = new Date()) {
    const otps = await this.prisma.otpCode.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 86_400_000) } } });
    const sessions = await this.prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: new Date(now.getTime() - 90 * 86_400_000) } }] } });
    const keys = await this.prisma.idempotencyKey.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 7 * 86_400_000) } } }).catch(() => ({ count: 0 }));
    return { otps: otps.count, sessions: sessions.count, keys: keys.count };
  }

  // ───────── email and push queue ─────────
  /** Sends queued emails and push messages. A failure is retried later, up to 5 times. */
  async sendDeliveries(limit = 50) {
    const now = new Date();
    const rows = await this.prisma.notificationDelivery.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: now } }, take: limit, orderBy: { nextAttemptAt: 'asc' },
      include: { notification: { include: { user: { select: { id: true, email: true, role: true } } } } },
    });
    let sent = 0, failed = 0;
    for (const r of rows) {
      // claim the row so two workers never send the same message
      const claim = await this.prisma.notificationDelivery.updateMany({ where: { id: r.id, status: 'PENDING', nextAttemptAt: { lte: now } }, data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + 120_000) } });
      if (!claim.count) continue;
      let ok = false, err = '';
      try {
        if (r.channel === 'EMAIL') {
          const footer = await this.settings.get('messages.emailFooter');
          ok = await this.mail.send(r.notification.user.email, r.notification.title, `${r.notification.message}\n\n${footer}`);
          if (!ok) err = 'Mail server refused the message';
        } else {
          const tokens = await this.prisma.deviceToken.findMany({ where: { userId: r.notification.userId } });
          if (!tokens.length) { ok = true; err = 'No device registered'; } else ok = await this.pushTo(tokens.map((t) => t.token), r.notification.title, r.notification.message, r.notification.link);
          if (!ok) err = 'Push service refused the message';
        }
      } catch (e) { err = (e as Error).message.slice(0, 200); }
      const tries = r.attempts + 1;
      if (ok) { await this.prisma.notificationDelivery.update({ where: { id: r.id }, data: { status: 'SENT', sentAt: new Date(), lastError: err || null, nextAttemptAt: null } }); sent++; }
      else if (tries >= MAX_TRIES) { await this.prisma.notificationDelivery.update({ where: { id: r.id }, data: { status: 'FAILED', lastError: err, nextAttemptAt: null } }); failed++; }
      else await this.prisma.notificationDelivery.update({ where: { id: r.id }, data: { lastError: err, nextAttemptAt: new Date(Date.now() + tries * 5 * 60_000) } });
    }
    return { sent, failed, tried: rows.length };
  }

  /** Expo push service (the app uses Expo). Never sends full ID or bank numbers: messages are already clean. */
  private async pushTo(tokens: string[], title: string, body: string, link?: string | null) {
    if (env.testMode && !process.env.PUSH_FORCE) return true; // developer mode: no outside call
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(tokens.map((to) => ({ to, title, body, data: { link }, sound: 'default' }))),
    });
    return res.ok;
  }
}
