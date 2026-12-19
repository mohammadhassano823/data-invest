import { Injectable, NotFoundException } from '@nestjs/common';
import { fromSen, toSen } from '@datainvest/shared';
import { Prisma } from '../generated/prisma/client';
import { rm } from '../common/money';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../prisma/prisma.service';

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');
const sen = (v: unknown) => toSen(rm(v as never));
const COUNTED = ['ACTIVE', 'MATURED', 'RETURN_PROCESSING', 'COMPLETED'];

type Inv = Prisma.InvestmentGetPayload<{ include: { planVersion: true; returns: true; losses: true } }>;

export interface InvestmentLine {
  id: string; reference: string; planName: string; status: string; invested: string; startDate: string; maturityDate: string;
  profitReceived: string; profitPending: string; loss: string; netResult: string; projectedFinal: string; counted: boolean;
}

/** One place that works out profit and loss, so the investor, the agent, the admin and the PDF always show the same numbers. */
@Injectable()
export class PortfolioService {
  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService) {}

  line(i: Inv): InvestmentLine {
    const counted = COUNTED.includes(i.status);
    const amount = sen(i.amount);
    let received = 0n, pending = 0n, loss = 0n;
    for (const r of i.returns) { if (r.status === 'PAID') received += sen(r.profit); else pending += sen(r.profit); }
    for (const l of i.losses) loss += sen(l.amount);
    if (!counted) { received = 0n; pending = 0n; }
    return {
      id: i.id, reference: i.reference, planName: i.planVersion.name, status: i.status, invested: fromSen(amount), startDate: day(i.startDate), maturityDate: day(i.maturityDate),
      profitReceived: fromSen(received), profitPending: fromSen(pending), loss: fromSen(loss), netResult: fromSen(received - loss),
      projectedFinal: fromSen(amount - loss + received + pending), counted,
    };
  }

  totals(lines: InvestmentLine[]) {
    let invested = 0n, received = 0n, pending = 0n, loss = 0n;
    for (const l of lines.filter((x) => x.counted)) { invested += toSen(l.invested); received += toSen(l.profitReceived); pending += toSen(l.profitPending); loss += toSen(l.loss); }
    const net = received - loss;
    return { invested: fromSen(invested), profitReceived: fromSen(received), profitPending: fromSen(pending), loss: fromSen(loss), netResult: fromSen(net < 0n ? -net : net), netIsLoss: net < 0n };
  }

  private include = { planVersion: true, returns: true, losses: true } as const;

  async forInvestor(investorId: string) {
    const rows = await this.prisma.investment.findMany({ where: { investorId }, orderBy: { createdAt: 'desc' }, include: this.include });
    const lines = rows.map((r) => this.line(r));
    return { totals: this.totals(lines), investments: lines, asOf: new Date().toISOString() };
  }

  async wallet(userId: string) {
    const [a, r] = await Promise.all([this.ledger.balance({ type: 'INVESTOR_AVAILABLE', userId }), this.ledger.balance({ type: 'INVESTOR_RESERVED', userId })]);
    return { available: fromSen(a), reserved: fromSen(r) };
  }

  /** Every investor with their totals (admin). */
  async directory(search?: string, agentId?: string) {
    const q = search?.trim();
    const investors = await this.prisma.investor.findMany({
      where: {
        ...(agentId ? { agentId } : {}),
        ...(q ? { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { user: { email: { contains: q, mode: 'insensitive' } } }, { user: { phone: { contains: q } } }] } : {}),
      },
      orderBy: { createdAt: 'desc' }, take: 500,
      include: { user: { select: { email: true, phone: true } }, agent: { select: { fullName: true } }, investments: { include: this.include } },
    });
    return investors.map((i) => {
      const lines = i.investments.map((x) => this.line(x));
      return { id: i.id, userId: i.userId, name: i.fullName, email: i.user.email, phone: i.user.phone, country: i.country, kycStatus: i.kycStatus, agent: i.agent?.fullName ?? null, joined: day(i.createdAt), investments: lines.filter((l) => l.counted).length, ...this.totals(lines) };
    });
  }

  async investorDetail(investorId: string, agentView = false) {
    const i = await this.prisma.investor.findUnique({
      where: { id: investorId },
      include: { user: { select: { email: true, phone: true, status: true, createdAt: true } }, agent: { select: { fullName: true } }, bankAccounts: { where: { status: { not: 'DISABLED' } } }, investments: { include: this.include, orderBy: { createdAt: 'desc' } } },
    });
    if (!i) throw new NotFoundException();
    const lines = i.investments.map((x) => this.line(x));
    const w = await this.wallet(i.userId);
    const base = {
      id: i.id, name: i.fullName, email: i.user.email, phone: i.user.phone, country: i.country, kycStatus: i.kycStatus, agent: i.agent?.fullName ?? null,
      joined: day(i.user.createdAt), wallet: w, totals: this.totals(lines), investments: lines,
    };
    if (agentView) return base; // An agent never sees ID, address, date of birth or bank details.
    const kyc = await this.prisma.kycSubmission.findFirst({ where: { investorId, status: 'APPROVED' }, orderBy: { attempt: 'desc' } });
    return {
      ...base, address: i.address, dateOfBirth: i.dateOfBirth ? day(i.dateOfBirth) : null, status: i.user.status,
      identity: kyc ? { type: kyc.idType, last4: kyc.idNumberLast4, legalName: kyc.legalName } : null,
      bankAccounts: i.bankAccounts.map((b) => ({ id: b.id, bankName: b.bankName, holderName: b.holderName, accountNumber: `•••• ${b.accountLast4}`, status: b.status })),
    };
  }
}
