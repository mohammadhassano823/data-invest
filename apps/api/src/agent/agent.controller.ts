import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { IsBoolean, IsDateString, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import { ClientIp, CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { IsRealAccountNumber } from '../common/bank-account';
import { AuditService } from '../common/services/audit.service';
import { CryptoService } from '../common/services/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { range } from '../portfolio/portfolio.controller';
import { StatementService } from '../portfolio/statement.service';
import { AgentService } from './agent.service';

class ReasonDto { @IsString() @MinLength(5) @MaxLength(500) reason!: string; }
class SwitchDto { @IsBoolean() enabled!: boolean; @IsString() @MinLength(5) @MaxLength(500) reason!: string; }
class RuleDto {
  @IsOptional() @IsIn(['DIRECT', 'REFERRAL']) type?: 'DIRECT' | 'REFERRAL';
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @Matches(/^(100|\d{1,2}(\.\d{1,4})?)$/, { message: 'Enter a percentage such as 2 or 1.5.' }) ratePercent?: string;
  @IsOptional() @Matches(/^\d{1,9}(\.\d{1,2})?$/, { message: 'Enter an amount such as 50 or 50.00.' }) fixedAmount?: string;
  @IsOptional() @Matches(/^\d{1,9}(\.\d{1,2})?$/, { message: 'Enter an amount such as 500 or 500.00.' }) minInvestment?: string;
  @IsDateString({ strict: true }) startsOn!: string;
  @IsOptional() @IsDateString({ strict: true }) endsOn?: string;
  @IsString() @MinLength(5) @MaxLength(500) reason!: string;
}
class RecruiterDto { @IsOptional() @IsUUID() recruiterId?: string; @IsString() @MinLength(5) @MaxLength(500) reason!: string; }
class MaxRateDto { @Matches(/^(100|\d{1,2}(\.\d{1,4})?)$/, { message: 'Enter a percentage such as 25.' }) maxRatePercent!: string; @IsString() @MinLength(5) @MaxLength(500) reason!: string; }
class RecoverDto { @IsString() @MaxLength(200) proofKey!: string; @IsString() @MinLength(3) @MaxLength(100) reference!: string; }
class PayDto { @IsString() @MaxLength(200) proofKey!: string; @IsString() @MinLength(3) @MaxLength(100) paymentReference!: string; }
class AssignDto { @IsOptional() @IsUUID() agentId?: string; @IsString() @MinLength(5) @MaxLength(500) reason!: string; }
class PayoutDto {
  @IsString() @MinLength(2) @MaxLength(80) bankName!: string;
  @IsString() @MinLength(2) @MaxLength(120) holderName!: string;
  @Matches(/^\d{6,20}$/, { message: 'Enter the account number using digits only.' }) @IsRealAccountNumber() accountNumber!: string;
}

@Controller('admin')
@Roles('SUPER_ADMIN')
export class AdminAgentController {
  constructor(private readonly s: AgentService, private readonly prisma: PrismaService, private readonly crypto: CryptoService, private readonly audit: AuditService) {}

  @Get('agents') list() { return this.s.list(); }
  @Get('agents/:id') get(@Param('id', ParseUUIDPipe) id: string) { return this.s.detail(id); }
  @Post('agents/:id/approve') @HttpCode(200) approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.approve(id, u, ip); }
  @Post('agents/:id/reject') @HttpCode(200) reject(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.reject(id, d.reason, u, ip); }
  @Post('agents/:id/suspend') @HttpCode(200) suspend(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.suspend(id, d.reason, u, ip); }
  @Post('investors/:id/agent') @HttpCode(200) assign(@Param('id', ParseUUIDPipe) id: string, @Body() d: AssignDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.assign(id, d.agentId ?? null, d.reason, u, ip); }

  @Get('commission') status() { return this.s.commissionStatus(); }
  @Post('commission/switch') @HttpCode(200) sw(@Body() d: SwitchDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.setCommissionEnabled(d.enabled, d.reason, u, ip); }
  @Post('commission/rules') @HttpCode(200) rule(@Body() d: RuleDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.createRule(d, u, ip); }
  @Post('commission/max-rate') @HttpCode(200) maxRate(@Body() d: MaxRateDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.setMaxRate(d.maxRatePercent, d.reason, u, ip); }
  @Get('commission-recoveries') recoveries(@Query('status') status?: string) { return this.s.recoveries(status); }
  @Post('commission-recoveries/:id/recovered') @HttpCode(200) recovered(@Param('id', ParseUUIDPipe) id: string, @Body() d: RecoverDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.markRecovered(id, d, u, ip); }
  @Post('commission-recoveries/:id/waive') @HttpCode(200) waive(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.waiveRecovery(id, d.reason, u, ip); }
  @Post('commission/rules/:id/end') @HttpCode(200) endRule(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.endRule(id, d.reason, u, ip); }
  @Post('agents/:id/recruiter') @HttpCode(200) recruiter(@Param('id', ParseUUIDPipe) id: string, @Body() d: RecruiterDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.setRecruiter(id, d.recruiterId ?? null, d.reason, u, ip); }
  @Get('commissions') commissions(@Query('status') status?: string, @Query('type') type?: string, @Query('agentId') agentId?: string, @Query('from') from?: string, @Query('to') to?: string, @Query('planId') planId?: string, @Query('search') search?: string) {
    return this.s.commissionsFor(agentId, status, { type, from, to, planId, search });
  }
  @Get('commissions/statement') statement(@Query('agentId') agentId?: string, @Query('from') from?: string, @Query('to') to?: string) { return this.s.commissionStatement({ agentId, from, to }); }
  /** Every commission with its full detail. Opens in Excel. */
  @Get('commissions/export.csv')
  async exportCsv(@Res() res: Response, @CurrentUser() u: AuthUser, @ClientIp() ip: string, @Query('status') status?: string, @Query('type') type?: string, @Query('agentId') agentId?: string, @Query('from') from?: string, @Query('to') to?: string, @Query('planId') planId?: string) {
    const rows = await this.s.commissionsFor(agentId, status, { type, from, to, planId });
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'COMMISSION_REPORT_EXPORTED', recordType: 'Report', recordId: 'commissions', ipAddress: ip });
    const q = (v: unknown) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
    const head = ['Date earned', 'Type', 'Agent', 'Referred by', 'Customer source agent', 'Customer', 'Investment', 'Plan', 'Invested (RM)', 'Rate %', 'Fixed (RM)', 'Commission (RM)', 'Status', 'Paid on', 'Payment reference'];
    const body = rows.map((r) => [r.createdAt.slice(0, 10), r.type, r.agent, r.referredBy, r.sourceAgent, r.investor, r.investment, r.plan, r.invested, r.ratePercent, r.fixedAmount, r.amount, r.status, r.paidAt?.slice(0, 10), r.paymentReference]);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="commissions.csv"', 'Cache-Control': 'no-store' }).send('\uFEFF' + [head, ...body].map((r) => r.map(q).join(',')).join('\r\n'));
  }
  @Post('commissions/by-investment/:investmentId/reverse') @HttpCode(200) cReverseInv(@Param('investmentId', ParseUUIDPipe) id: string, @Body() d: ReasonDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.reverseInvestmentCommissions(id, d.reason, u, ip); }
  @Post('commissions/:id/approve') @HttpCode(200) cApprove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.approveCommission(id, u, ip); }
  @Post('commissions/:id/pay') @HttpCode(200) cPay(@Param('id', ParseUUIDPipe) id: string, @Body() d: PayDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.payCommission(id, d, u, ip); }
  @Post('commissions/:id/reverse') @HttpCode(200) cReverse(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.reverseCommission(id, d.reason, u, ip); }

  /** The agent's payout account is verified by an admin before any commission is sent to it. */
  @Post('agents/:id/payout-accounts/:bankId/verify') @HttpCode(200)
  async verifyPayout(@Param('id', ParseUUIDPipe) id: string, @Param('bankId', ParseUUIDPipe) bankId: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const r = await this.prisma.bankAccount.updateMany({ where: { id: bankId, agentId: id }, data: { status: 'VERIFIED', verifiedById: u.id } });
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'AGENT_PAYOUT_VERIFIED', recordType: 'BankAccount', recordId: bankId, ipAddress: ip });
    return { ok: r.count === 1 };
  }
  @Post('agents/:id/payout-accounts/:bankId/reveal') @HttpCode(200)
  async reveal(@Param('id', ParseUUIDPipe) id: string, @Param('bankId', ParseUUIDPipe) bankId: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const b = await this.prisma.bankAccount.findFirst({ where: { id: bankId, agentId: id } });
    if (!b) return { accountNumber: null };
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'BANK_NUMBER_REVEALED', recordType: 'BankAccount', recordId: bankId, ipAddress: ip });
    return { accountNumber: this.crypto.decrypt(b.accountNumberEnc) };
  }
}

@Controller('agent')
@Roles('AGENT')
export class AgentController {
  constructor(private readonly s: AgentService, private readonly prisma: PrismaService, private readonly st: StatementService, private readonly audit: AuditService) {}

  @Get('profile')
  async profile(@CurrentUser() u: AuthUser) {
    const a = await this.prisma.agent.findUniqueOrThrow({ where: { userId: u.id }, include: { user: { select: { email: true, phone: true } }, bankAccounts: true } });
    // The referral code works only after approval.
    return {
      fullName: a.fullName, email: a.user.email, phone: a.user.phone, status: a.status, businessName: a.businessName, ssmNumber: a.ssmNumber, rejectionReason: a.rejectionReason,
      referralCode: a.status === 'APPROVED' ? a.referralCode : null,
      payoutAccounts: a.bankAccounts.map((b) => ({ id: b.id, bankName: b.bankName, holderName: b.holderName, accountNumber: `•••• ${b.accountLast4}`, status: b.status })),
    };
  }
  @Get('summary') async summary(@CurrentUser() u: AuthUser) { return this.s.summary((await this.s.me(u.id)).id); }
  @Get('investors') async investors(@CurrentUser() u: AuthUser, @Query('search') search?: string) { return this.s.myInvestors((await this.s.me(u.id)).id, search); }
  @Get('investors/:id') async investor(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.myInvestor((await this.s.me(u.id)).id, id); }
  @Get('commissions') async commissions(@CurrentUser() u: AuthUser, @Query('type') type?: string) { return this.s.commissionsFor((await this.s.me(u.id)).id, undefined, { type }, true); }
  @Get('recruits') async recruits(@CurrentUser() u: AuthUser) { return this.s.myRecruits((await this.s.me(u.id)).id); }
  @Get('performance') async performance(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) { return this.s.performance((await this.s.me(u.id)).id, from, to); }
  @Get('investments') async investments(@CurrentUser() u: AuthUser, @Query('customerId') customerId?: string, @Query('planId') planId?: string, @Query('status') status?: string, @Query('from') from?: string, @Query('to') to?: string) {
    return this.s.customerInvestments((await this.s.me(u.id)).id, { customerId, planId, status, from, to });
  }

  @Post('payout-account') @HttpCode(200)
  async payout(@CurrentUser() u: AuthUser, @Body() d: PayoutDto, @ClientIp() ip: string) { return this.s.setPayoutAccount(await this.s.me(u.id), d, ip); }

  /** A report on one of the agent's investors: profit and loss only, never wallet movements or the investor's email. */
  @Get('investors/:id/statement')
  async statement(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('from') from: string | undefined, @Query('to') to: string | undefined, @Res() res: Response, @ClientIp() ip: string) {
    const agent = await this.s.me(u.id);
    await this.s.myInvestor(agent.id, id); // 404 for anyone else's investor
    const { f, t } = range(from, to);
    const r = await this.st.forInvestor(id, f, t, { walletDetail: false });
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'STATEMENT_DOWNLOADED_BY_AGENT', recordType: 'Investor', recordId: id, newValue: { reference: r.reference }, ipAddress: ip });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${r.fileName}"`, 'Cache-Control': 'no-store' }).send(r.pdf);
  }
}
