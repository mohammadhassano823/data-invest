import { Injectable, NotFoundException } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { rm } from '../common/money';
import { SettingsService } from '../common/services/settings.service';
import { PrismaService } from '../prisma/prisma.service';

const NAVY = '#071B3D';
const GOLD = '#B7791F';
const MUTED = '#536A8A';
const day = (d: Date) => d.toISOString().slice(0, 10);
const fmt = (v: unknown) => `RM ${Number(String(v)).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Share certificates, the holder's share statement, the public share information and the register export. */
@Injectable()
export class ShareDocsService {
  constructor(private readonly prisma: PrismaService, private readonly settings: SettingsService) {}

  private async build(draw: (doc: PDFKit.PDFDocument, company: string) => void, title: string) {
    const company = await this.settings.get('company.name');
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: title, Author: company } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));
    draw(doc, company);
    doc.end();
    return done;
  }

  /** Only the holder can open their own certificate: anyone else gets "not found". */
  async certificate(userId: string, certNo: string) {
    const r = await this.prisma.shareRegisterEntry.findFirst({ where: { certificateNo: certNo, investor: { userId } }, include: { category: true, investor: { select: { fullName: true } } } });
    if (!r) throw new NotFoundException();
    const pdf = await this.build((doc, company) => {
      doc.rect(30, 30, doc.page.width - 60, doc.page.height - 60).lineWidth(2).strokeColor(GOLD).stroke();
      doc.fillColor(NAVY).fontSize(26).text(company, 50, 90, { align: 'center' });
      doc.moveDown(0.5).fontSize(16).fillColor(GOLD).text('SHARE CERTIFICATE', { align: 'center' });
      doc.moveDown(2).fontSize(12).fillColor(MUTED).text('This certifies that', { align: 'center' });
      doc.moveDown(0.6).fontSize(22).fillColor(NAVY).text(r.investor.fullName, { align: 'center' });
      doc.moveDown(0.8).fontSize(12).fillColor(MUTED).text('is the registered holder of', { align: 'center' });
      doc.moveDown(0.6).fontSize(22).fillColor(NAVY).text(`${r.quantity.toLocaleString('en-MY')} ${r.category.name} shares`, { align: 'center' });
      doc.moveDown(0.6).fontSize(12).fillColor(MUTED).text(`issued at ${fmt(r.pricePerShare)} per share`, { align: 'center' });
      doc.moveDown(3);
      doc.fontSize(11).fillColor(NAVY).text(`Certificate number: ${r.certificateNo}`, { align: 'center' });
      doc.text(`Date of issue: ${day(r.createdAt)}`, { align: 'center' });
      doc.moveDown(1).fontSize(9).fillColor(MUTED).text(`Rights: ${r.category.rights}`, 90, doc.y, { width: doc.page.width - 180, align: 'center' });
      doc.fontSize(8).text('This copy was produced from the company\'s shareholder register. The register is the official record.', 90, doc.page.height - 100, { width: doc.page.width - 180, align: 'center' });
    }, `Certificate ${r.certificateNo}`);
    return { pdf, fileName: `${r.certificateNo}.pdf` };
  }

  async statement(userId: string) {
    const inv = await this.prisma.investor.findUniqueOrThrow({ where: { userId } });
    const [holdings, register, payouts] = await Promise.all([
      this.prisma.shareholding.findMany({ where: { investorId: inv.id, quantity: { gt: 0 } }, include: { category: true } }),
      this.prisma.shareRegisterEntry.findMany({ where: { investorId: inv.id }, orderBy: { createdAt: 'asc' }, include: { category: true } }),
      this.prisma.dividendPayout.findMany({ where: { investorId: inv.id }, orderBy: { createdAt: 'asc' }, include: { dividend: { include: { category: { select: { name: true } } } } } }),
    ]);
    const pdf = await this.build((doc, company) => {
      doc.fillColor(NAVY).fontSize(20).text(`${company} – Share statement`);
      doc.fontSize(10).fillColor(MUTED).text(`${inv.fullName} · created ${new Date().toISOString().slice(0, 10)}`).moveDown();
      const section = (t: string, lines: string[], empty: string) => {
        doc.fillColor(GOLD).fontSize(12).text(t).moveDown(0.3);
        doc.fillColor(NAVY).fontSize(10);
        if (!lines.length) doc.fillColor(MUTED).text(empty); else for (const l of lines) doc.text(l);
        doc.moveDown();
      };
      section('Shares held', holdings.map((h) => `${h.category.name}: ${h.quantity} shares at ${fmt(h.category.pricePerShare)} = ${fmt(Number(h.category.pricePerShare) * h.quantity)}`), 'You do not hold any shares.');
      section('Purchase history', register.map((r) => `${day(r.createdAt)}  ${r.certificateNo}  ${r.category.name}  ${r.quantity} @ ${fmt(r.pricePerShare)}`), 'No purchases yet.');
      section('Dividends', payouts.map((p) => `${day(p.dividend.paymentDate)}  ${p.dividend.category.name}  ${p.quantity} shares  ${fmt(p.amount)}  ${p.paid ? 'paid' : 'declared'}`), 'No dividends yet.');
      doc.fontSize(8).fillColor(MUTED).text('Dividends are paid only from real profit that was recorded with proof. They are not guaranteed.');
    }, 'Share statement');
    return { pdf, fileName: `share-statement-${day(new Date())}.pdf` };
  }

  /** What the public Shareholder Information page shows. Nothing is shown while shares are switched off. */
  async publicInfo() {
    const enabled = await this.settings.get('shares.enabled');
    if (!enabled) return { enabled: false, terms: null, classes: [] };
    const rows = await this.prisma.shareCategory.findMany({ where: { active: true }, orderBy: { name: 'asc' } });
    const pend = await this.prisma.shareOrder.groupBy({ by: ['categoryId'], where: { status: { in: ['UNDER_REVIEW', 'PENDING', 'PAYMENT_PENDING'] } }, _sum: { quantity: true } });
    return {
      enabled: true, terms: await this.settings.get('shares.terms'),
      classes: rows.map((c) => ({ id: c.id, name: c.name, rights: c.rights, pricePerShare: rm(c.pricePerShare), availableQuantity: c.authorizedQuantity - c.issuedQuantity - (pend.find((p) => p.categoryId === c.id)?._sum.quantity ?? 0), minQuantity: c.minQuantity })),
    };
  }

  async priceHistory(categoryId: string) {
    const rows = await this.prisma.sharePriceHistory.findMany({ where: { categoryId }, orderBy: { effectiveFrom: 'desc' } });
    return rows.map((r) => ({ price: rm(r.price), effectiveFrom: r.effectiveFrom }));
  }

  async registerCsv() {
    const rows = await this.prisma.shareholding.findMany({ where: { quantity: { gt: 0 } }, include: { category: true, investor: { select: { fullName: true, createdAt: true } } }, orderBy: [{ categoryId: 'asc' }, { quantity: 'desc' }] });
    const esc = (v: string | number) => { let s = String(v); if (/^[=+\-@]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [['Holder', 'Category', 'Quantity', 'Ownership % of issued', 'Price per share (RM)'].join(',')];
    for (const h of rows) lines.push([h.investor.fullName, h.category.name, h.quantity, h.category.issuedQuantity ? ((h.quantity / h.category.issuedQuantity) * 100).toFixed(2) : '0.00', rm(h.category.pricePerShare)].map(esc).join(','));
    return lines.join('\n');
  }
}
