import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import PDFDocument from 'pdfkit';
import { fromSen, toSen } from '@datainvest/shared';
import { rm } from '../common/money';
import { SettingsService } from '../common/services/settings.service';
import { PrismaService } from '../prisma/prisma.service';
import { PortfolioService } from './portfolio.service';

const NAVY = '#071B3D';
const GOLD = '#F59E0B'; // the website's gold button colour
const GOLD_LIGHT = '#FFC34D';
const TINT = '#EEF3FB';
const MUTED = '#536A8A';
const fmt = (v: string | number) => `RM ${Number(v).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (d: Date) => d.toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export interface StatementResult { pdf: Buffer; fileName: string; reference: string }

@Injectable()
export class StatementService {
  constructor(private readonly prisma: PrismaService, private readonly portfolio: PortfolioService, private readonly settings: SettingsService) {}

  /** The period is date AND time, so it can be a month, a day or a few hours. */
  async forInvestor(investorId: string, from: Date, to: Date, opts: { walletDetail?: boolean } = {}): Promise<StatementResult> {
    const wd = opts.walletDetail !== false; // an agent's copy leaves out the investor's wallet and email
    const inv = await this.prisma.investor.findUniqueOrThrow({ where: { id: investorId }, include: { user: { select: { email: true } }, agent: { select: { fullName: true } } } });
    const [summary, wallet, company] = await Promise.all([this.portfolio.forInvestor(investorId), this.portfolio.wallet(inv.userId), this.settings.get('company.name')]);

    const acct = wd ? await this.prisma.ledgerAccount.findFirst({ where: { type: 'INVESTOR_AVAILABLE', userId: inv.userId } }) : null;
    const lines = acct ? await this.prisma.ledgerLine.findMany({ where: { accountId: acct.id, createdAt: { gte: from, lte: to } }, orderBy: { createdAt: 'asc' }, include: { journal: true }, take: 2000 }) : [];
    const losses = await this.prisma.investmentLoss.findMany({ where: { investment: { investorId }, createdAt: { gte: from, lte: to } }, include: { investment: { select: { reference: true } } }, orderBy: { createdAt: 'asc' } });

    const reference = `STM-${randomUUID().slice(0, 8).toUpperCase()}`;
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: `Statement ${reference}`, Author: company } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));

    const W = doc.page.width - 80;
    const row = (cols: { t: string; w: number; align?: 'left' | 'right'; bold?: boolean; color?: string }[], y: number) => {
      let x = 40;
      for (const c of cols) { doc.font(c.bold ? 'Helvetica-Bold' : 'Helvetica').fillColor(c.color ?? '#111827').fontSize(8.5).text(c.t, x, y, { width: c.w - 6, align: c.align ?? 'left', lineBreak: false, ellipsis: true }); x += c.w; }
    };
    const ensure = (h: number) => { if (doc.y + h > doc.page.height - 70) doc.addPage(); };
    const heading = (t: string) => { ensure(40); doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).fillColor(NAVY).text(t, 40, doc.y, { width: W }); doc.moveTo(40, doc.y + 2).lineTo(40 + W, doc.y + 2).strokeColor(GOLD_LIGHT).lineWidth(1.2).stroke().lineWidth(1); doc.moveDown(0.6); };

    doc.rect(0, 0, doc.page.width, 70).fill(NAVY);
    doc.rect(0, 70, doc.page.width, 4).fill(GOLD_LIGHT);
    // the three gold bars of the DataNexaPro mark
    doc.rect(40, 40, 6, 12).fill(GOLD_LIGHT); doc.rect(49, 32, 6, 20).fill(GOLD_LIGHT); doc.rect(58, 22, 6, 30).fill(GOLD_LIGHT);
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#FFFFFF').text(company, 76, 22);
    doc.font('Helvetica').fontSize(10).fillColor(GOLD_LIGHT).text('Investment statement', 76, 46);
    doc.fillColor('#111827').y = 92;

    doc.font('Helvetica-Bold').fontSize(14).fillColor(NAVY).text(inv.fullName, 40, 96);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`${wd ? inv.user.email + '  ·  ' : ''}Statement ${reference}`, 40, doc.y + 2);
    doc.text(`Period: ${when(from)} to ${when(to)} (Malaysia time)`).text(`Created: ${when(new Date())}`);

    heading('Summary (live position)');
    const t = summary.totals;
    const box = (label: string, value: string, color = NAVY, x = 0) => {
      const bx = 40 + x * (W / 4); const by = doc.y;
      doc.roundedRect(bx, by, W / 4 - 8, 46, 6).fillAndStroke(TINT, '#D5DFEF');
      doc.rect(bx, by + 8, 3, 30).fill(GOLD);
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(label, bx + 10, by + 9, { width: W / 4 - 26, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(12).fillColor(color).text(value, bx + 10, by + 22, { width: W / 4 - 26, lineBreak: false });
    };
    const top = doc.y;
    doc.y = top; box('Invested', fmt(t.invested), NAVY, 0);
    doc.y = top; box('Profit received', fmt(t.profitReceived), '#138A5B', 1);
    doc.y = top; box('Loss recorded', fmt(t.loss), Number(t.loss) > 0 ? '#B42318' : NAVY, 2);
    doc.y = top; box(t.netIsLoss ? 'Net result (LOSS)' : 'Net result (PROFIT)', `${t.netIsLoss ? '−' : ''}${fmt(t.netResult)}`, t.netIsLoss ? '#B42318' : '#138A5B', 3);
    doc.y = top + 58;
    doc.font('Helvetica').fontSize(9).fillColor('#111827').text(`Profit still to be paid: ${fmt(t.profitPending)}${wd ? `   ·   Wallet available: ${fmt(wallet.available)}   ·   On hold: ${fmt(wallet.reserved)}` : ''}`, 40, doc.y);

    heading('Your investments');
    const cols = [{ t: 'Reference', w: 92 }, { t: 'Plan', w: 100 }, { t: 'Status', w: 62 }, { t: 'Invested', w: 62, align: 'right' as const }, { t: 'Profit paid', w: 62, align: 'right' as const }, { t: 'Loss', w: 52, align: 'right' as const }, { t: 'Paid on', w: 85 }];
    row(cols.map((c) => ({ ...c, bold: true, color: MUTED })), doc.y); doc.y += 14;
    for (const l of summary.investments) {
      ensure(16);
      row([{ t: l.reference, w: 92 }, { t: l.planName, w: 100 }, { t: l.status.replace(/_/g, ' '), w: 62 }, { t: fmt(l.invested), w: 62, align: 'right' }, { t: fmt(l.profitReceived), w: 62, align: 'right' }, { t: Number(l.loss) > 0 ? fmt(l.loss) : '—', w: 52, align: 'right', color: Number(l.loss) > 0 ? '#B42318' : undefined }, { t: l.maturityDate, w: 85 }], doc.y);
      doc.y += 14;
    }
    if (summary.investments.length === 0) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('No investments yet.', 40, doc.y);

    if (losses.length) {
      heading('Losses recorded in this period');
      for (const l of losses) { ensure(28); doc.font('Helvetica-Bold').fontSize(9).fillColor('#B42318').text(`${fmt(l.amount.toString())}  ·  ${l.investment.reference}  ·  ${l.lossDate.toISOString().slice(0, 10)}`, 40, doc.y); doc.font('Helvetica').fontSize(8.5).fillColor('#111827').text(l.reason, 40, doc.y, { width: W }); doc.moveDown(0.4); }
    }

    if (wd) {
    heading('Wallet activity in this period');
    const tc = [{ t: 'Date and time', w: 100 }, { t: 'Description', w: 215 }, { t: 'Money in', w: 70, align: 'right' as const }, { t: 'Money out', w: 70, align: 'right' as const }, { t: 'Balance', w: 60, align: 'right' as const }];
    row(tc.map((c) => ({ ...c, bold: true, color: MUTED })), doc.y); doc.y += 14;
    let cin = 0n, cout = 0n;
    for (const l of lines) {
      ensure(16);
      const a = toSen(rm(l.amount)); const isIn = l.direction === 'CREDIT';
      if (isIn) cin += a; else cout += a;
      row([{ t: when(l.createdAt), w: 100 }, { t: l.journal.description ?? l.journal.type, w: 215 }, { t: isIn ? fmt(rm(l.amount)) : '', w: 70, align: 'right', color: '#138A5B' }, { t: isIn ? '' : fmt(rm(l.amount)), w: 70, align: 'right', color: '#B42318' }, { t: fmt(rm(l.balanceAfter)), w: 60, align: 'right' }], doc.y);
      doc.y += 14;
    }
    if (lines.length === 0) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('No wallet activity in this period.', 40, doc.y);
    else { ensure(20); doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY).text(`Total in ${fmt(fromSen(cin))}   ·   Total out ${fmt(fromSen(cout))}`, 40, doc.y + 4); }

    }
    ensure(50);
    doc.moveDown(2).font('Helvetica').fontSize(7.5).fillColor(MUTED).text('Returns are not guaranteed and can be lower than projected. Figures come from the company ledger and match the records in your account. If anything looks wrong, please contact support and quote the statement reference.', 40, doc.y, { width: W });
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // the footer sits inside the bottom margin; without this the drawing adds an empty page
      doc.rect(0, doc.page.height - 34, doc.page.width, 34).fill(NAVY);
      doc.rect(0, doc.page.height - 36, doc.page.width, 2).fill(GOLD_LIGHT);
      doc.font('Helvetica').fontSize(8).fillColor('#FFFFFF').text(`${company}  ·  Statement ${reference}`, 40, doc.page.height - 22, { lineBreak: false });
      doc.fillColor(GOLD_LIGHT).text(`Page ${i + 1} of ${range.count}`, doc.page.width - 140, doc.page.height - 22, { width: 100, align: 'right', lineBreak: false });
    }
    doc.end();
    const pdf = await done;
    const hash = createHash('sha256').update(pdf).digest('hex').slice(0, 12);
    return { pdf, fileName: `statement-${from.toISOString().slice(0, 10)}-to-${to.toISOString().slice(0, 10)}-${hash}.pdf`, reference };
  }
}
