import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import type { LegalDocType } from '../generated/prisma/enums';
import { env } from '../config/env';
import type { AuthUser } from '../common/decorators';
import { AccessService } from '../common/services/access.service';
import { AuditService } from '../common/services/audit.service';
import { MailService } from '../common/services/mail.service';
import { RealMoneyService, REQUIRED_COMPLIANCE_TYPES } from '../common/services/real-money.service';
import { SettingsService } from '../common/services/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Website content, legal documents, enquiries, announcements and compliance documents (PDF 7.11, 7.12, 14). */
@Injectable()
export class ContentService {
  private readonly log = new Logger('Content');
  constructor(
    private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly settings: SettingsService,
    private readonly mail: MailService, private readonly notes: NotificationsService, private readonly storage: StorageService,
    private readonly realMoney: RealMoneyService, private readonly access: AccessService,
  ) {}

  // ───────────────────────── public website ─────────────────────────
  async site() {
    const [name, address, phone, email, hours, map, regNo, licence, mission, notice, logoKey, rm, sharesOn] = await Promise.all([
      this.settings.get('company.name'), this.settings.get('company.address'), this.settings.get('company.phone'), this.settings.get('company.email'),
      this.settings.get('company.officeHours'), this.settings.get('company.mapLink'), this.settings.get('company.registrationNumber'),
      this.settings.get('company.licenceDetails'), this.settings.get('company.mission'), this.settings.get('system.maintenanceNotice'),
      this.settings.get('company.logoKey'), this.realMoney.status(), this.settings.get('shares.enabled'),
    ]);
    const banners = await this.prisma.banner.findMany({ where: { status: 'PUBLISHED' }, orderBy: { position: 'asc' } });
    return {
      company: { name, address, phone, email, officeHours: hours, mapLink: map, registrationNumber: regNo, licenceDetails: licence, mission },
      business: await this.businessInfo(),
      logoUrl: logoKey ? this.storage.signedUrl(logoKey, 3600) : null,
      maintenanceNotice: notice || null,
      banners: banners.map((b) => ({ id: b.id, title: b.title, link: b.link, imageUrl: b.imageKey ? this.storage.signedUrl(b.imageKey, 3600) : null })),
      realMoneyOpen: rm.open, testMode: env.testMode, sharesEnabled: sharesOn,
    };
  }

  /** Where the money is used. Only what the admin has written; nothing is filled in by the system. */
  async businessInfo() {
    const [activity, type, website, location, useOfFunds, howProfitIsMade, risks] = await Promise.all(
      ['business.activity', 'business.type', 'business.website', 'business.location', 'business.useOfFunds', 'business.howProfitIsMade', 'business.risks'].map((k) => this.settings.get(k as never)),
    ) as string[];
    return { activity, type, website, location, useOfFunds, howProfitIsMade, risks, filledIn: !!(activity || useOfFunds || howProfitIsMade) };
  }

  /** The oldest app version that may still be used. The app asks for an update when it is older. */
  async appConfig() { return { minAppVersion: await this.settings.get('system.minAppVersion'), requireAgentCode: await this.settings.get('registration.requireAgentCode') }; }

  /** A phone registers for push messages. One token belongs to one person; a token seen on a new login moves to that person. */
  async saveDevice(userId: string, token: string, platform: string) {
    await this.prisma.deviceToken.upsert({ where: { token }, create: { userId, token, platform }, update: { userId, platform } });
    return { ok: true };
  }
  async removeDevice(userId: string, token: string) { await this.prisma.deviceToken.deleteMany({ where: { userId, token } }); return { ok: true }; }

  async publicPage(slug: string, preview = false) {
    const p = await this.prisma.websitePage.findUnique({ where: { slug } });
    if (!p) throw new NotFoundException();
    if (preview) return { slug: p.slug, title: p.title, sections: p.draft ?? p.sections, seoTitle: p.seoTitle, seoDescription: p.seoDescription, preview: true };
    if (p.status !== 'PUBLISHED') throw new NotFoundException();
    return { slug: p.slug, title: p.title, sections: p.sections, seoTitle: p.seoTitle, seoDescription: p.seoDescription };
  }

  async publicFaqs() {
    const rows = await this.prisma.faq.findMany({ where: { status: 'PUBLISHED' }, orderBy: [{ category: 'asc' }, { position: 'asc' }] });
    return rows.map((f) => ({ id: f.id, category: f.category, question: f.question, answer: f.answer }));
  }

  async publicLegal(type: LegalDocType) {
    const d = await this.prisma.legalDocument.findFirst({ where: env.isProduction ? { type, status: 'PUBLISHED' } : { type, status: 'PUBLISHED' }, orderBy: { version: 'desc' } })
      ?? (env.isProduction ? null : await this.prisma.legalDocument.findFirst({ where: { type }, orderBy: { version: 'desc' } }));
    if (!d) throw new NotFoundException({ code: 'NOT_PUBLISHED', message: 'This document has not been published yet.' });
    return { type: d.type, title: d.title, version: d.version, publishedAt: d.publishedAt, text: d.text, draft: d.status !== 'PUBLISHED' };
  }

  /** Contact form. A hidden field and a minimum fill-in time catch simple bots; the route is also rate limited. */
  /** A signed time stamp given to the page when the form opens. A bot cannot make one up, and a form sent in under three seconds is not a person. */
  contactToken() {
    const ts = String(Date.now());
    return { token: `${ts}.${createHmac('sha256', env.hmacKey).update(`contact:${ts}`).digest('hex')}` };
  }
  private tokenAge(token?: string) {
    const [ts, sig] = (token ?? '').split('.');
    if (!ts || !sig || !/^\d{10,15}$/.test(ts)) return null;
    const want = createHmac('sha256', env.hmacKey).update(`contact:${ts}`).digest();
    const got = Buffer.from(sig, 'hex');
    if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
    return Date.now() - Number(ts);
  }
  async enquire(d: { name: string; email: string; phone?: string; message: string; website?: string; token?: string }) {
    if (d.website) return { ok: true }; // a person never fills the hidden field; pretend it worked
    const age = this.tokenAge(d.token);
    if (age === null || age < 3000 || age > 4 * 3_600_000) {
      throw new BadRequestException({ code: 'FORM_EXPIRED', message: age !== null && age < 3000 ? 'Please take a moment to check your message, then send it again.' : 'This form has expired. Please reload the page and try again.' });
    }
    if ((d.message.match(/https?:\/\//g) ?? []).length > 2) throw new BadRequestException({ code: 'SPAM', field: 'message', message: 'Please remove the extra links from your message.' });
    // the same person sending the same text again within ten minutes is ignored (double clicks, bots that repeat)
    const again = await this.prisma.enquiry.findFirst({ where: { email: d.email.toLowerCase(), message: d.message, createdAt: { gte: new Date(Date.now() - 600_000) } }, select: { id: true } });
    if (again) return { ok: true };
    const row = await this.prisma.enquiry.create({ data: { name: d.name, email: d.email.toLowerCase(), phone: d.phone, message: d.message } });
    const to = (await this.settings.get('company.email')) || env.enquiryTo;
    // The text is plain; the visitor's address goes in Reply-To only after it was checked as an email address by the form rules.
    if (to) await this.mail.send(to, `New website enquiry from ${d.name.replace(/[\r\n]+/g, ' ')}`, `Name: ${d.name}\nEmail: ${d.email}${d.phone ? `\nPhone: ${d.phone}` : ''}\n\n${d.message}`, d.email);
    return { ok: true, id: row.id };
  }

  // ───────────────────────── admin: pages ─────────────────────────
  async pages() {
    const rows = await this.prisma.websitePage.findMany({ orderBy: { slug: 'asc' } });
    return rows.map((p) => ({ slug: p.slug, title: p.title, status: p.status, hasDraft: p.draft !== null, updatedAt: p.updatedAt }));
  }
  async page(slug: string) {
    const p = await this.prisma.websitePage.findUnique({ where: { slug } });
    if (!p) throw new NotFoundException();
    return { slug: p.slug, title: p.title, status: p.status, published: p.sections, draft: p.draft, seoTitle: p.seoTitle, seoDescription: p.seoDescription, updatedAt: p.updatedAt };
  }
  async saveDraft(slug: string, d: { title: string; sections: unknown; seoTitle?: string; seoDescription?: string }, a: AuthUser, ip?: string) {
    if (!SLUG.test(slug)) throw new BadRequestException({ code: 'VALIDATION', field: 'slug', message: 'Use lower-case words joined by dashes.' });
    const sections = JSON.parse(JSON.stringify(d.sections));
    const existing = await this.prisma.websitePage.findUnique({ where: { slug } });
    await this.prisma.websitePage.upsert({
      where: { slug },
      create: { slug, title: d.title, sections: [], draft: sections, seoTitle: d.seoTitle, seoDescription: d.seoDescription, status: 'DRAFT' },
      update: { title: d.title, draft: sections, seoTitle: d.seoTitle ?? existing?.seoTitle, seoDescription: d.seoDescription ?? existing?.seoDescription },
    });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'PAGE_DRAFT_SAVED', recordType: 'WebsitePage', recordId: slug, ipAddress: ip });
    return this.page(slug);
  }
  async publishPage(slug: string, a: AuthUser, ip?: string) {
    const p = await this.prisma.websitePage.findUnique({ where: { slug } });
    if (!p) throw new NotFoundException();
    if (p.draft === null && p.status === 'PUBLISHED') throw new ConflictException({ code: 'NOTHING_TO_PUBLISH', message: 'There is no new draft to publish.' });
    await this.prisma.websitePage.update({ where: { slug }, data: { sections: (p.draft ?? p.sections) as never, draft: Prisma.DbNull, status: 'PUBLISHED' } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'PAGE_PUBLISHED', recordType: 'WebsitePage', recordId: slug, ipAddress: ip });
    return this.page(slug);
  }
  async hidePage(slug: string, a: AuthUser, ip?: string) {
    const r = await this.prisma.websitePage.updateMany({ where: { slug }, data: { status: 'HIDDEN' } });
    if (!r.count) throw new NotFoundException();
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'PAGE_HIDDEN', recordType: 'WebsitePage', recordId: slug, ipAddress: ip });
    return this.page(slug);
  }

  // ───────────────────────── admin: faqs and banners ─────────────────────────
  adminFaqs() { return this.prisma.faq.findMany({ orderBy: [{ category: 'asc' }, { position: 'asc' }] }); }
  async saveFaq(id: string | null, d: { category: string; question: string; answer: string; position?: number; visible?: boolean }, a: AuthUser, ip?: string) {
    const data = { category: d.category, question: d.question, answer: d.answer, position: d.position ?? 0, status: d.visible === false ? ('HIDDEN' as const) : ('PUBLISHED' as const) };
    const row = id ? await this.prisma.faq.update({ where: { id }, data }).catch(() => { throw new NotFoundException(); }) : await this.prisma.faq.create({ data });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: id ? 'FAQ_UPDATED' : 'FAQ_CREATED', recordType: 'Faq', recordId: row.id, ipAddress: ip });
    return row;
  }
  adminBanners() { return this.prisma.banner.findMany({ orderBy: { position: 'asc' } }); }
  async saveBanner(id: string | null, d: { title: string; link?: string; imageKey?: string; position?: number; visible?: boolean }, a: AuthUser, ip?: string) {
    const data = { title: d.title, link: d.link, imageKey: d.imageKey, position: d.position ?? 0, status: d.visible ? ('PUBLISHED' as const) : ('HIDDEN' as const) };
    const row = id ? await this.prisma.banner.update({ where: { id }, data }).catch(() => { throw new NotFoundException(); }) : await this.prisma.banner.create({ data });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: id ? 'BANNER_UPDATED' : 'BANNER_CREATED', recordType: 'Banner', recordId: row.id, ipAddress: ip });
    return row;
  }
  async saveImage(buffer: Buffer) { return { key: (await this.storage.save(buffer, 'content')).key }; }

  // ───────────────────────── admin: legal documents ─────────────────────────
  async legalList() {
    const rows = await this.prisma.legalDocument.findMany({ orderBy: [{ type: 'asc' }, { version: 'desc' }], include: { _count: { select: { consents: true } } } });
    return rows.map((d) => ({ id: d.id, type: d.type, version: d.version, title: d.title, status: d.status, publishedAt: d.publishedAt, accepted: d._count.consents, text: d.text }));
  }
  async legalDraft(d: { type: LegalDocType; title: string; text: string }, a: AuthUser, ip?: string) {
    const last = await this.prisma.legalDocument.findFirst({ where: { type: d.type }, orderBy: { version: 'desc' } });
    if (last && last.status === 'DRAFT') {
      const row = await this.prisma.legalDocument.update({ where: { id: last.id }, data: { title: d.title, text: d.text } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'LEGAL_DRAFT_SAVED', recordType: 'LegalDocument', recordId: row.id, ipAddress: ip });
      return row;
    }
    const row = await this.prisma.legalDocument.create({ data: { type: d.type, version: (last?.version ?? 0) + 1, title: d.title, text: d.text, createdById: a.id } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'LEGAL_DRAFT_CREATED', recordType: 'LegalDocument', recordId: row.id, ipAddress: ip });
    return row;
  }
  /** Each publish is a new locked version. Everyone must accept it before their next money request. */
  async legalPublish(id: string, a: AuthUser, ip?: string) {
    const d = await this.prisma.legalDocument.findUnique({ where: { id } });
    if (!d) throw new NotFoundException();
    if (d.status === 'PUBLISHED') throw new ConflictException({ code: 'ALREADY_PUBLISHED', message: 'This version is already published. Create a new version to change it.' });
    const row = await this.prisma.legalDocument.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'LEGAL_PUBLISHED', recordType: 'LegalDocument', recordId: id, newValue: { type: d.type, version: d.version }, ipAddress: ip });
    return row;
  }

  // ───────────────────────── legal re-acceptance ─────────────────────────
  legalPending(userId: string) { return this.access.legalPending(userId); }
  async acceptLegal(userId: string, ids: string[], ip?: string) {
    const pending = await this.legalPending(userId);
    const want = pending.filter((p) => ids.includes(p.id));
    if (want.length !== pending.length) throw new BadRequestException({ code: 'ACCEPT_ALL', message: 'Please accept every updated document.' });
    for (const p of want) await this.prisma.consent.upsert({ where: { userId_documentId: { userId, documentId: p.id } }, create: { userId, documentId: p.id, ipAddress: ip }, update: {} });
    await this.audit.log({ actorId: userId, action: 'LEGAL_REACCEPTED', recordType: 'LegalDocument', recordId: want.map((w) => w.id).join(','), ipAddress: ip });
    return { ok: true };
  }

  // ───────────────────────── admin: enquiries ─────────────────────────
  async enquiries(handled?: string) {
    return this.prisma.enquiry.findMany({ where: handled === 'yes' ? { handledAt: { not: null } } : handled === 'no' ? { handledAt: null } : undefined, orderBy: { createdAt: 'desc' }, take: 200 });
  }
  async handleEnquiry(id: string, a: AuthUser, ip?: string) {
    const r = await this.prisma.enquiry.updateMany({ where: { id, handledAt: null }, data: { handledAt: new Date() } });
    if (!r.count) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found or already handled.' });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'ENQUIRY_HANDLED', recordType: 'Enquiry', recordId: id, ipAddress: ip });
    return { ok: true };
  }

  // ───────────────────────── announcements ─────────────────────────
  announcements() { return this.prisma.announcement.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }); }

  async createAnnouncement(d: { title: string; message: string; audience: 'ALL' | 'INVESTORS' | 'AGENTS'; sendEmail?: boolean; sendPush?: boolean; scheduledAt?: string }, a: AuthUser, ip?: string) {
    const at = d.scheduledAt ? new Date(d.scheduledAt) : null;
    if (at && at.getTime() < Date.now() - 60_000) throw new BadRequestException({ code: 'VALIDATION', field: 'scheduledAt', message: 'The schedule time is in the past.' });
    const row = await this.prisma.announcement.create({ data: { title: d.title, message: d.message, audience: d.audience, sendEmail: !!d.sendEmail, sendPush: !!d.sendPush, scheduledAt: at, createdById: a.id } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'ANNOUNCEMENT_CREATED', recordType: 'Announcement', recordId: row.id, ipAddress: ip });
    if (!at) await this.deliver(row.id);
    return this.prisma.announcement.findUniqueOrThrow({ where: { id: row.id } });
  }

  /** Sends once: the row is claimed first, so running twice never sends twice. */
  async deliver(id: string): Promise<number> {
    const claimed = await this.prisma.announcement.updateMany({ where: { id, sentAt: null }, data: { sentAt: new Date() } });
    if (!claimed.count) return 0;
    const a = await this.prisma.announcement.findUniqueOrThrow({ where: { id } });
    const roles = a.audience === 'ALL' ? (['INVESTOR', 'AGENT'] as const) : a.audience === 'INVESTORS' ? (['INVESTOR'] as const) : (['AGENT'] as const);
    const users = await this.prisma.user.findMany({ where: { role: { in: [...roles] }, status: 'ACTIVE', emailVerifiedAt: { not: null } }, select: { id: true, role: true } });
    for (const u of users) {
      await this.notes.notify({
        userId: u.id, type: 'ANNOUNCEMENT', title: a.title, message: a.message, link: u.role === 'AGENT' ? '/agent' : '/investor',
        email: a.sendEmail, push: a.sendPush && u.role === 'INVESTOR', // push is only for investors using the app
      });
    }
    return users.length;
  }

  async dueAnnouncements() {
    const due = await this.prisma.announcement.findMany({ where: { sentAt: null, scheduledAt: { lte: new Date() } }, select: { id: true } });
    let n = 0;
    for (const d of due) n += await this.deliver(d.id);
    return n;
  }

  /** What an investor or agent sees on their home page. */
  async visibleAnnouncements(role: 'INVESTOR' | 'AGENT') {
    const rows = await this.prisma.announcement.findMany({ where: { sentAt: { not: null }, audience: { in: ['ALL', role === 'INVESTOR' ? 'INVESTORS' : 'AGENTS'] } }, orderBy: { sentAt: 'desc' }, take: 5 });
    return rows.map((r) => ({ id: r.id, title: r.title, message: r.message, sentAt: r.sentAt }));
  }

  // ───────────────────────── compliance documents ─────────────────────────
  async compliance() {
    const [docs, rm] = await Promise.all([this.prisma.complianceDocument.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }), this.realMoney.status()]);
    const reviewers = await this.prisma.user.findMany({ where: { id: { in: docs.map((d) => d.reviewerId).filter((x): x is string => !!x) } }, select: { id: true, email: true } });
    const em = new Map(reviewers.map((r) => [r.id, r.email]));
    const soon = new Date(Date.now() + 30 * 86_400_000);
    return {
      required: REQUIRED_COMPLIANCE_TYPES, missing: rm.missing, realMoneySwitchedOn: rm.switchedOn, realMoneyOpen: rm.open, testMode: rm.testMode,
      documents: docs.map((d) => ({
        id: d.id, type: d.type, status: d.status, expiresOn: day(d.expiresOn), note: d.note, createdAt: d.createdAt, reviewedBy: d.reviewerId ? em.get(d.reviewerId) ?? null : null,
        expiringSoon: d.status === 'APPROVED' && !!d.expiresOn && d.expiresOn < soon, expired: !!d.expiresOn && d.expiresOn < new Date(),
      })),
    };
  }
  async uploadCompliance(buffer: Buffer, d: { type: string; expiresOn?: string; note?: string }, a: AuthUser, ip?: string) {
    const key = (await this.storage.save(buffer, 'compliance')).key;
    const row = await this.prisma.complianceDocument.create({ data: { type: d.type, fileKey: key, expiresOn: d.expiresOn ? new Date(d.expiresOn) : null, note: d.note } });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMPLIANCE_UPLOADED', recordType: 'ComplianceDocument', recordId: row.id, ipAddress: ip });
    return { id: row.id };
  }
  async decideCompliance(id: string, approve: boolean, note: string | undefined, a: AuthUser, ip?: string) {
    if (!approve && (!note || note.trim().length < 3)) throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'note', message: 'Please write a reason.' });
    const r = await this.prisma.complianceDocument.updateMany({ where: { id, status: 'PENDING' }, data: { status: approve ? 'APPROVED' : 'REJECTED', reviewerId: a.id, note } });
    if (!r.count) throw new ConflictException({ code: 'WRONG_STATE', message: 'This document was already reviewed.' });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: approve ? 'COMPLIANCE_APPROVED' : 'COMPLIANCE_REJECTED', recordType: 'ComplianceDocument', recordId: id, reason: note, ipAddress: ip });
    return { ok: true };
  }
  async complianceFile(id: string, a: AuthUser, ip?: string) {
    const d = await this.prisma.complianceDocument.findUnique({ where: { id } });
    if (!d) throw new NotFoundException();
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'COMPLIANCE_FILE_VIEWED', recordType: 'ComplianceDocument', recordId: id, ipAddress: ip });
    return { url: this.storage.signedUrl(d.fileKey, 120) };
  }

  /** Daily: warn the admin about approved documents ending within 30 days, and mark ended ones as expired. */
  async checkComplianceExpiry() {
    const now = new Date();
    const expired = await this.prisma.complianceDocument.updateMany({ where: { status: 'APPROVED', expiresOn: { lt: now } }, data: { status: 'EXPIRED' } });
    const soon = await this.prisma.complianceDocument.findMany({ where: { status: 'APPROVED', expiresOn: { gte: now, lte: new Date(now.getTime() + 30 * 86_400_000) } } });
    const admins = await this.prisma.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } });
    let warned = 0;
    for (const d of soon) {
      for (const ad of admins) {
        const link = `/admin/compliance?doc=${d.id}`;
        if (await this.prisma.notification.findFirst({ where: { userId: ad.id, link } })) continue;
        await this.notes.notify({ userId: ad.id, type: 'SYSTEM', title: 'A legal document ends soon', message: `${d.type.replace(/_/g, ' ').toLowerCase()} ends on ${day(d.expiresOn)}. New deposits and investments stop when it ends.`, link });
        warned++;
      }
    }
    return { expired: expired.count, warned };
  }

  // ───────────────────────── logo and test email ─────────────────────────
  async saveLogo(buffer: Buffer, a: AuthUser, ip?: string) {
    const key = (await this.storage.save(buffer, 'content')).key;
    await this.settings.set('company.logoKey', key);
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'LOGO_CHANGED', recordType: 'Setting', recordId: 'company.logoKey', ipAddress: ip });
    return { ok: true };
  }
  async testEmail(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const ok = await this.mail.send(u.email, 'DataNexaPro test email', 'This is a test email. If you can read it, email sending works.');
    if (!ok) this.log.warn('Test email failed');
    return { sent: ok, to: u.email.replace(/^(.).*(@.*)$/, '$1***$2') };
  }
}
