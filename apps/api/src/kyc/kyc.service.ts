import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Role } from '../generated/prisma/enums';
import { AuditService } from '../common/services/audit.service';
import { CryptoService } from '../common/services/crypto.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { sniffMime } from '../storage/file-check';
import { StorageService } from '../storage/storage.service';
import type { SubmitKycDto } from './kyc.dto';

type Actor = { id: string; role: Role };
const normId = (s: string) => s.replace(/[\s-]/g, '').toUpperCase();
const day = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class KycService {
  constructor(
    private readonly prisma: PrismaService, private readonly crypto: CryptoService, private readonly storage: StorageService,
    private readonly audit: AuditService, private readonly notes: NotificationsService,
  ) {}

  // ───────── investor ─────────
  async upload(userId: string, buffer: Buffer) {
    const saved = await this.storage.save(buffer, `kyc/${userId}`);
    return { key: saved.key };
  }

  async status(userId: string) {
    const inv = await this.prisma.investor.findUniqueOrThrow({ where: { userId } });
    const last = await this.prisma.kycSubmission.findFirst({ where: { investorId: inv.id }, orderBy: { attempt: 'desc' } });
    return {
      status: inv.kycStatus,
      attempt: last?.attempt ?? 0,
      note: last && ['REJECTED', 'RESUBMISSION_REQUIRED'].includes(last.status) ? last.decisionNote : null,
      submittedAt: last?.submittedAt ?? null,
    };
  }

  async submit(userId: string, dto: SubmitKycDto) {
    const inv = await this.prisma.investor.findUniqueOrThrow({ where: { userId } });
    if (!['NOT_SUBMITTED', 'REJECTED', 'RESUBMISSION_REQUIRED'].includes(inv.kycStatus)) {
      throw new ConflictException({ code: 'WRONG_STATE', message: inv.kycStatus === 'APPROVED' ? 'Your identity is already verified.' : 'Your documents are already being checked.' });
    }
    const dob = new Date(dto.dateOfBirth);
    const age = (Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000);
    if (age < 18) throw new BadRequestException({ code: 'UNDERAGE', field: 'dateOfBirth', message: 'You must be at least 18 years old.' });
    if (age > 120) throw new BadRequestException({ code: 'VALIDATION', field: 'dateOfBirth', message: 'Please check the date of birth.' });

    const types = dto.documents.map((d) => d.type);
    if (new Set(types).size !== types.length) throw new BadRequestException({ code: 'VALIDATION', field: 'documents', message: 'Send each document only once.' });
    const needBack = dto.idType === 'NRIC' || dto.idType === 'DRIVING_LICENCE';
    const required: ('ID_FRONT' | 'ID_BACK' | 'SELFIE')[] = needBack ? ['ID_FRONT', 'ID_BACK', 'SELFIE'] : ['ID_FRONT', 'SELFIE'];
    for (const t of required) {
      if (!types.includes(t)) throw new BadRequestException({ code: 'DOCUMENT_MISSING', field: 'documents', message: `Please upload: ${t.replace('_', ' ').toLowerCase()}.` });
    }
    const files: { type: (typeof types)[number]; key: string; mime: string; size: number }[] = [];
    for (const d of dto.documents) {
      if (!d.key.startsWith(`kyc/${userId}/`)) throw new BadRequestException({ code: 'DOCUMENT_INVALID', message: 'Please upload the document again.' });
      const buf = await this.storage.read(d.key);
      files.push({ type: d.type, key: d.key, mime: sniffMime(buf) ?? 'application/octet-stream', size: buf.length });
    }

    const id = normId(dto.idNumber);
    const last = await this.prisma.kycSubmission.findFirst({ where: { investorId: inv.id }, orderBy: { attempt: 'desc' } });
    await this.prisma.$transaction(async (tx) => {
      await tx.kycSubmission.create({
        data: {
          investorId: inv.id, attempt: (last?.attempt ?? 0) + 1, legalName: dto.legalName, idType: dto.idType,
          idNumberEnc: this.crypto.encrypt(id), idNumberLast4: id.slice(-4), idNumberHash: this.crypto.hmac(id),
          dateOfBirth: dob, address: dto.address, status: 'SUBMITTED',
          documents: { create: files.map((f) => ({ type: f.type, storageKey: f.key, mimeType: f.mime, sizeBytes: f.size })) },
        },
      });
      await tx.investor.update({ where: { id: inv.id }, data: { kycStatus: 'SUBMITTED' } });
      await tx.statusHistory.create({ data: { entityType: 'KYC', entityId: inv.id, fromStatus: inv.kycStatus, toStatus: 'SUBMITTED', actorId: userId } });
    });
    return this.status(userId);
  }

  // ───────── admin ─────────
  async list(status?: string) {
    const rows = await this.prisma.kycSubmission.findMany({
      where: status ? { status: status as never } : { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
      orderBy: { submittedAt: 'asc' }, take: 200, include: { investor: { select: { fullName: true, country: true } } },
    });
    return rows.map((r) => ({ id: r.id, investorName: r.investor.fullName, legalName: r.legalName, country: r.investor.country, idType: r.idType, idNumberLast4: r.idNumberLast4, status: r.status, attempt: r.attempt, submittedAt: r.submittedAt }));
  }

  async get(id: string) {
    const r = await this.prisma.kycSubmission.findUnique({ where: { id }, include: { documents: true, investor: { select: { fullName: true, country: true, userId: true } } } });
    if (!r) throw new NotFoundException();
    const same = await this.prisma.kycSubmission.findMany({ where: { idNumberHash: r.idNumberHash, investorId: { not: r.investorId } }, select: { investor: { select: { fullName: true } } } });
    const earlier = await this.prisma.kycSubmission.findMany({ where: { investorId: r.investorId, id: { not: id } }, orderBy: { attempt: 'asc' }, select: { attempt: true, status: true, decisionNote: true, decidedAt: true, submittedAt: true } });
    return {
      earlier: earlier.map((e) => ({ attempt: e.attempt, status: e.status, note: e.decisionNote, decidedAt: e.decidedAt, submittedAt: e.submittedAt })),
      signupName: r.investor.fullName, nameMatchesSignup: r.investor.fullName.toLowerCase().replace(/[^a-z0-9]/g, '') === r.legalName.toLowerCase().replace(/[^a-z0-9]/g, ''),
      id: r.id, status: r.status, attempt: r.attempt, investorName: r.investor.fullName, legalName: r.legalName, country: r.investor.country,
      idType: r.idType, idNumberLast4: r.idNumberLast4, dateOfBirth: day(r.dateOfBirth), address: r.address, decisionNote: r.decisionNote,
      duplicateIdentity: same.length > 0, duplicateWith: same.map((s) => s.investor.fullName),
      documents: r.documents.map((d) => ({ type: d.type, mimeType: d.mimeType, url: this.storage.signedUrl(d.storageKey) })),
    };
  }

  private async decide(id: string, to: 'APPROVED' | 'REJECTED' | 'RESUBMISSION_REQUIRED', note: string | undefined, a: Actor, ip?: string) {
    if (to !== 'APPROVED' && (!note || note.trim().length < 3)) {
      throw new BadRequestException({ code: 'REASON_REQUIRED', field: 'note', message: 'Please give a reason. The investor will see it.' });
    }
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.kycSubmission.findUnique({ where: { id }, include: { investor: true } });
      if (!r) throw new NotFoundException();
      if (to === 'APPROVED') {
        // The same identity number on two accounts blocks approval (section 4).
        const dup = await tx.kycSubmission.findFirst({ where: { idNumberHash: r.idNumberHash, investorId: { not: r.investorId }, status: 'APPROVED' } });
        if (dup) throw new ConflictException({ code: 'DUPLICATE_IDENTITY', message: 'This identity number is already verified on another account.' });
      }
      const claim = await tx.kycSubmission.updateMany({ where: { id, status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } }, data: { status: to, reviewerId: a.id, decisionNote: note ?? null, decidedAt: new Date() } });
      if (claim.count === 0) throw new ConflictException({ code: 'WRONG_STATE', message: 'This submission was already decided.' });
      const data: Record<string, unknown> = { kycStatus: to };
      if (to === 'APPROVED') { data.dateOfBirth = r.dateOfBirth; data.address = r.address; }
      await tx.investor.update({ where: { id: r.investorId }, data });
      await tx.statusHistory.create({ data: { entityType: 'KYC', entityId: r.investorId, fromStatus: r.investor.kycStatus, toStatus: to, actorId: a.id, reason: note } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: `KYC_${to}`, recordType: 'KycSubmission', recordId: id, reason: note, ipAddress: ip }, tx);
      const msg = to === 'APPROVED' ? 'Your identity is verified. You can now deposit and invest.' : to === 'REJECTED' ? `Your verification was not approved: ${note}` : `Please send your documents again: ${note}`;
      await this.notes.notify({ userId: r.investor.userId, type: 'KYC', title: to === 'APPROVED' ? 'Identity verified' : 'Verification update', message: msg, link: '/investor/kyc' }, tx);
      return { ok: true };
    });
  }

  approve(id: string, note: string | undefined, a: Actor, ip?: string) { return this.decide(id, 'APPROVED', note, a, ip); }
  reject(id: string, note: string | undefined, a: Actor, ip?: string) { return this.decide(id, 'REJECTED', note, a, ip); }
  requestResubmission(id: string, note: string | undefined, a: Actor, ip?: string) { return this.decide(id, 'RESUBMISSION_REQUIRED', note, a, ip); }
}
