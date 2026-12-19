import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { IsDateString, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import { ClientIp, CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { AuditService } from '../common/services/audit.service';
import { CryptoService } from '../common/services/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { LossService } from './loss.service';
import { range } from './portfolio.controller';
import { PortfolioService } from './portfolio.service';
import { StatementService } from './statement.service';

export class LossDto {
  @Matches(/^\d{1,13}(\.\d{1,2})?$/, { message: 'Enter an amount in RM with up to two decimals.' }) amount!: string;
  @IsDateString({ strict: true }) lossDate!: string;
  @IsString() @MinLength(10) @MaxLength(1000) reason!: string;
  @IsString() @MaxLength(200) proofKey!: string;
}
export class PlanLossDto {
  @Matches(/^\d{1,3}(\.\d{1,2})?$/, { message: 'Enter a percentage like 5 or 2.5.' }) percent!: string;
  @IsDateString({ strict: true }) lossDate!: string;
  @IsString() @MinLength(10) @MaxLength(1000) reason!: string;
  @IsString() @MaxLength(200) proofKey!: string;
}

const csv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

@Controller('admin')
@Roles('SUPER_ADMIN')
export class AdminPortfolioController {
  constructor(private readonly p: PortfolioService, private readonly loss: LossService, private readonly st: StatementService, private readonly prisma: PrismaService, private readonly crypto: CryptoService, private readonly audit: AuditService) {}

  @Get('investors') list(@Query('search') search?: string) { return this.p.directory(search); }
  @Get('investors/:id') get(@Param('id', ParseUUIDPipe) id: string) { return this.p.investorDetail(id); }

  /** The full bank account number is shown only on request, and every request is written to the audit log. */
  @Post('investors/:id/bank-accounts/:bankId/reveal') @HttpCode(200)
  async reveal(@Param('id', ParseUUIDPipe) id: string, @Param('bankId', ParseUUIDPipe) bankId: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const b = await this.prisma.bankAccount.findFirst({ where: { id: bankId, investorId: id } });
    if (!b) return { accountNumber: null };
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'BANK_NUMBER_REVEALED', recordType: 'BankAccount', recordId: bankId, ipAddress: ip });
    return { accountNumber: this.crypto.decrypt(b.accountNumberEnc) };
  }

  @Get('investors/:id/statement')
  async statement(@Param('id', ParseUUIDPipe) id: string, @Query('from') from: string | undefined, @Query('to') to: string | undefined, @CurrentUser() u: AuthUser, @Res() res: Response, @ClientIp() ip: string) {
    const { f, t } = range(from, to);
    const r = await this.st.forInvestor(id, f, t);
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'STATEMENT_DOWNLOADED_BY_ADMIN', recordType: 'Investor', recordId: id, newValue: { reference: r.reference }, ipAddress: ip });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${r.fileName}"`, 'Cache-Control': 'no-store' }).send(r.pdf);
  }

  /** One row per investor with their totals. Opens in Excel. */
  @Get('reports/investors.csv')
  async directoryCsv(@Res() res: Response, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const rows = await this.p.directory();
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'INVESTOR_REPORT_EXPORTED', recordType: 'Report', recordId: 'investors', ipAddress: ip });
    const head = ['Name', 'Email', 'Phone', 'Country', 'Identity check', 'Agent', 'Joined', 'Investments', 'Invested (RM)', 'Profit received (RM)', 'Profit pending (RM)', 'Loss (RM)', 'Net result (RM)', 'Net is loss'];
    const body = rows.map((r) => [r.name, r.email, r.phone, r.country, r.kycStatus, r.agent ?? '', r.joined, r.investments, r.invested, r.profitReceived, r.profitPending, r.loss, r.netResult, r.netIsLoss ? 'YES' : 'no'].map(csv).join(','));
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="investors.csv"', 'Cache-Control': 'no-store' }).send('\uFEFF' + [head.map(csv).join(','), ...body].join('\r\n'));
  }

  @Post('investments/:id/loss') @HttpCode(200)
  recordLoss(@Param('id', ParseUUIDPipe) id: string, @Body() d: LossDto, @CurrentUser() u: AuthUser) { return this.loss.onInvestment(id, d, u); }

  @Post('plans/:id/loss') @HttpCode(200)
  planLoss(@Param('id', ParseUUIDPipe) id: string, @Body() d: PlanLossDto, @CurrentUser() u: AuthUser) { return this.loss.onPlan(id, d, u); }
}
