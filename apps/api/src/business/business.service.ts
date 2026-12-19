import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { fromSen, toSen, todayMY } from '@datainvest/shared';
import type { Role } from '../generated/prisma/enums';
import { AuditService } from '../common/services/audit.service';
import { ReferenceService } from '../common/services/reference.service';
import { PrismaService } from '../prisma/prisma.service';
import type { EntryDto, ReverseDto, UnitDto } from './business.dto';

type Actor = { id: string; role: Role };
const month = (d: Date) => d.toISOString().slice(0, 7);

/**
 * The books of the real business, unit by unit (online or offline).
 * Profit = income - costs - losses, counted only from entries that have proof. Entries are never changed:
 * a mistake is cancelled by a reversal and entered again, so the history stays honest.
 */
@Injectable()
export class BusinessService {
  constructor(private readonly prisma: PrismaService, private readonly refs: ReferenceService, private readonly audit: AuditService) {}

  // ───────── units ─────────
  async saveUnit(id: string | null, d: UnitDto, a: Actor, ip?: string) {
    const clash = await this.prisma.businessUnit.findUnique({ where: { name: d.name } });
    if (clash && clash.id !== id) throw new ConflictException({ code: 'DUPLICATE', field: 'name', message: 'A business unit with this name already exists.' });
    const data = { name: d.name, mode: d.mode, description: d.description ?? '', location: d.location ?? '', website: d.website ?? '', ...(d.active !== undefined ? { active: d.active } : {}) };
    const u = id ? await this.prisma.businessUnit.update({ where: { id }, data }) : await this.prisma.businessUnit.create({ data });
    await this.audit.log({ actorId: a.id, actorRole: a.role, action: id ? 'BUSINESS_UNIT_CHANGED' : 'BUSINESS_UNIT_CREATED', recordType: 'BusinessUnit', recordId: u.id, newValue: data, ipAddress: ip });
    return u;
  }

  // ───────── entries ─────────
  async record(d: EntryDto, a: Actor, ip?: string) {
    if (!d.proofKey.startsWith('proofs/')) throw new BadRequestException({ code: 'PROOF_REQUIRED', field: 'proofKey', message: 'Please upload the proof (invoice, bill or bank statement) first.' });
    const unit = await this.prisma.businessUnit.findUnique({ where: { id: d.unitId } });
    if (!unit || !unit.active) throw new BadRequestException({ code: 'UNIT_INVALID', field: 'unitId', message: 'Choose an active business unit.' });
    if (d.entryDate > todayMY()) throw new BadRequestException({ code: 'DATE_FUTURE', field: 'entryDate', message: 'The date cannot be in the future.' });
    if (toSen(d.amount) <= 0n) throw new BadRequestException({ code: 'VALIDATION', field: 'amount', message: 'The amount must be more than zero.' });
    return this.prisma.$transaction(async (tx) => {
      const reference = await this.refs.next('BIZ', tx);
      const e = await tx.businessEntry.create({ data: { reference, unitId: d.unitId, kind: d.kind, category: d.category, description: d.description, amount: fromSen(toSen(d.amount)), entryDate: new Date(d.entryDate), proofKey: d.proofKey, recordedById: a.id } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'BUSINESS_ENTRY_RECORDED', recordType: 'BusinessEntry', recordId: e.id, newValue: { reference, kind: d.kind, amount: d.amount, unit: unit.name }, ipAddress: ip }, tx);
      return e;
    });
  }

  async reverse(id: string, d: ReverseDto, a: Actor, ip?: string) {
    const e = await this.prisma.businessEntry.findUnique({ where: { id } });
    if (!e) throw new NotFoundException();
    if (e.reversesId) throw new ConflictException({ code: 'ALREADY_REVERSAL', message: 'This line is itself a cancellation. Enter the correct amount as a new line instead.' });
    const done = await this.prisma.businessEntry.findUnique({ where: { reversesId: id } });
    if (done) throw new ConflictException({ code: 'ALREADY_REVERSED', message: 'This line was already cancelled.' });
    return this.prisma.$transaction(async (tx) => {
      const reference = await this.refs.next('BIZ', tx);
      const r = await tx.businessEntry.create({ data: { reference, unitId: e.unitId, kind: e.kind, category: e.category, description: `Cancels ${e.reference}`, amount: e.amount, entryDate: new Date(todayMY()), proofKey: e.proofKey, reversesId: e.id, reason: d.reason, recordedById: a.id } });
      await this.audit.log({ actorId: a.id, actorRole: a.role, action: 'BUSINESS_ENTRY_REVERSED', recordType: 'BusinessEntry', recordId: e.id, reason: d.reason, newValue: { reversal: reference }, ipAddress: ip }, tx);
      return r;
    });
  }

  async entries(q: { unitId?: string; month?: string; kind?: string }) {
    const rows = await this.prisma.businessEntry.findMany({
      where: { ...(q.unitId ? { unitId: q.unitId } : {}), ...(q.kind ? { kind: q.kind } : {}), ...(q.month ? { entryDate: { gte: new Date(`${q.month}-01`), lt: new Date(new Date(`${q.month}-01`).setUTCMonth(new Date(`${q.month}-01`).getUTCMonth() + 1)) } } : {}) },
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }], take: 300, include: { unit: { select: { name: true, mode: true } } },
    });
    const reversed = new Set((await this.prisma.businessEntry.findMany({ where: { reversesId: { not: null } }, select: { reversesId: true } })).map((r) => r.reversesId));
    return rows.map((r) => ({ id: r.id, reference: r.reference, unit: r.unit.name, mode: r.unit.mode, kind: r.kind, category: r.category, description: r.description, amount: String(r.amount), entryDate: r.entryDate.toISOString().slice(0, 10), isReversal: !!r.reversesId, reversed: reversed.has(r.id), reason: r.reason, createdAt: r.createdAt }));
  }

  /** Signed URL for the proof file of one line (admin and auditor only). */
  async proofKey(id: string) { const e = await this.prisma.businessEntry.findUnique({ where: { id }, select: { proofKey: true } }); if (!e) throw new NotFoundException(); return e.proofKey; }

  // ───────── summaries ─────────
  /** Per unit and per month: income, costs, losses and net. Cancelled lines and their cancellations are left out. */
  async summary(opts: { months?: number; publicView?: boolean } = {}) {
    const months = Math.min(Math.max(opts.months ?? 6, 1), 24);
    const [units, rows] = await Promise.all([
      this.prisma.businessUnit.findMany({ where: opts.publicView ? { active: true } : {}, orderBy: { createdAt: 'asc' } }),
      this.prisma.businessEntry.findMany({ orderBy: { entryDate: 'asc' } }),
    ]);
    const cancelled = new Set<string>();
    for (const r of rows) if (r.reversesId) { cancelled.add(r.reversesId); cancelled.add(r.id); }
    const live = rows.filter((r) => !cancelled.has(r.id));
    const keys: string[] = [];
    const now = new Date(todayMY());
    for (let i = months - 1; i >= 0; i--) { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)); keys.push(month(d)); }
    const calc = (list: typeof live) => {
      let inc = 0n, exp = 0n, loss = 0n;
      for (const r of list) { const s = toSen(String(r.amount)); if (r.kind === 'INCOME') inc += s; else if (r.kind === 'EXPENSE') exp += s; else loss += s; }
      return { income: fromSen(inc), expenses: fromSen(exp), losses: fromSen(loss), net: fromSen(inc - exp - loss), netIsLoss: inc - exp - loss < 0n };
    };
    const out = units.map((u) => {
      const mine = live.filter((r) => r.unitId === u.id);
      const byMonth = keys.map((k) => {
        const m = mine.filter((r) => month(r.entryDate) === k);
        const cats: Record<string, string> = {};
        const sums = new Map<string, bigint>();
        for (const r of m) sums.set(`${r.kind}:${r.category}`, (sums.get(`${r.kind}:${r.category}`) ?? 0n) + toSen(String(r.amount)));
        for (const [c, v] of sums) cats[c] = fromSen(v);
        return { month: k, ...calc(m), categories: cats };
      });
      return { id: u.id, name: u.name, mode: u.mode, description: u.description, location: u.location, website: u.website, active: u.active, total: calc(mine), months: byMonth };
    });
    return { units: out, total: calc(live), monthKeys: keys, note: 'Income, costs and losses count only when proof was uploaded. Cancelled lines are left out.' };
  }
}
