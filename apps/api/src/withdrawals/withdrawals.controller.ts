import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ClientIp, CurrentUser, RequireActive, Roles, type AuthUser } from '../common/decorators';
import { Idempotent } from '../common/interceptors/idempotency.interceptor';
import { AddBankAccountDto, CreateWithdrawalDto, MarkPaidDto, NoteDto } from './withdrawals.dto';
import { WithdrawalsService } from './withdrawals.service';

@Controller('investor')
@Roles('INVESTOR')
export class InvestorWithdrawalsController {
  constructor(private readonly s: WithdrawalsService) {}

  @Post('bank-accounts/otp') @HttpCode(200) @RequireActive() bankOtp(@CurrentUser() u: AuthUser) { return this.s.sendBankOtp(u.id); }
  @Post('bank-accounts') @RequireActive() addBank(@CurrentUser() u: AuthUser, @Body() d: AddBankAccountDto) { return this.s.addBank(u.id, d); }
  @Get('bank-accounts') banks(@CurrentUser() u: AuthUser) { return this.s.myBanks(u.id); }
  @Delete('bank-accounts/:id') @RequireActive() removeBank(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeBank(u.id, id); }

  @Get('withdrawal-rules') rules() { return this.s.rules(); }
  @Post('withdrawals/otp') @HttpCode(200) @RequireActive() otp(@CurrentUser() u: AuthUser) { return this.s.sendWithdrawalOtp(u.id); }
  @Post('withdrawals') @RequireActive() @Idempotent() create(@CurrentUser() u: AuthUser, @Body() d: CreateWithdrawalDto) { return this.s.create(u.id, d); }
  @Get('withdrawals') list(@CurrentUser() u: AuthUser) { return this.s.mine(u.id); }
  @Post('withdrawals/:id/cancel') @HttpCode(200) @RequireActive() cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.cancel(u.id, id); }
}

@Controller('admin')
@Roles('SUPER_ADMIN')
export class AdminWithdrawalsController {
  constructor(private readonly s: WithdrawalsService) {}

  @Get('bank-accounts') banks(@Query('status') status?: string) { return this.s.adminBanks(status); }
  @Post('bank-accounts/:id/verify') @HttpCode(200)
  verify(@Param('id', ParseUUIDPipe) id: string, @Body() d: NoteDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.decideBank(id, 'VERIFIED', d.note, u, ip); }
  @Post('bank-accounts/:id/reject') @HttpCode(200)
  rejectBank(@Param('id', ParseUUIDPipe) id: string, @Body() d: NoteDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.decideBank(id, 'REJECTED', d.note, u, ip); }

  @Get('withdrawals') list(@Query('status') status?: string) { return this.s.adminList(status); }
  @Get('withdrawals/:id') get(@Param('id', ParseUUIDPipe) id: string) { return this.s.adminGet(id); }
  @Post('withdrawals/:id/approve') @HttpCode(200) approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.approve(id, u, ip); }
  @Post('withdrawals/:id/processing') @HttpCode(200) processing(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.startProcessing(id, u, ip); }
  @Post('withdrawals/:id/reject') @HttpCode(200) reject(@Param('id', ParseUUIDPipe) id: string, @Body() d: NoteDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.reject(id, d.note, u, ip); }
  @Post('withdrawals/:id/fail') @HttpCode(200) fail(@Param('id', ParseUUIDPipe) id: string, @Body() d: NoteDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.fail(id, d.note, u, ip); }
  @Post('withdrawals/:id/paid') @HttpCode(200) paid(@Param('id', ParseUUIDPipe) id: string, @Body() d: MarkPaidDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.markPaid(id, d, u, ip); }

  @Post('withdrawal-proofs')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  proof(@UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Please choose a file.' });
    return this.s.uploadProof(file.buffer);
  }
}
