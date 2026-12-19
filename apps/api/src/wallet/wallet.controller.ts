import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { ClientIp, CurrentUser, RequireActive, Roles, type AuthUser } from '../common/decorators';
import { Idempotent } from '../common/interceptors/idempotency.interceptor';
import { StorageService } from '../storage/storage.service';
import { CreateDepositDto, DecisionDto, HistoryQueryDto, PaymentMethodDto, SubmitReceiptDto } from './wallet.dto';
import { WalletService } from './wallet.service';

@Controller('investor')
@Roles('INVESTOR')
export class InvestorWalletController {
  constructor(private readonly wallet: WalletService, private readonly storage: StorageService) {}

  @Get('wallet') summary(@CurrentUser() u: AuthUser) { return this.wallet.summary(u.id); }
  @Get('wallet/history') history(@CurrentUser() u: AuthUser, @Query() q: HistoryQueryDto) { return this.wallet.history(u.id, q.page ?? 1, q); }
  @Get('wallet/history.csv') async historyCsv(@CurrentUser() u: AuthUser, @Query() q: HistoryQueryDto, @Res() res: Response) {
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="wallet-history.csv"', 'Cache-Control': 'no-store' }).send(await this.wallet.historyCsv(u.id, q));
  }
  @Get('payment-methods') methods() { return this.wallet.enabledMethods(); }

  @Post('deposits') @RequireActive() @Idempotent()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateDepositDto) { return this.wallet.createDeposit(u.id, dto); }

  @Get('deposits') list(@CurrentUser() u: AuthUser) { return this.wallet.myDeposits(u.id); }
  @Get('deposits/:id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.wallet.myDeposit(u.id, id); }

  @Post('deposits/:id/receipt') @HttpCode(200) @RequireActive() @Idempotent()
  receipt(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubmitReceiptDto) { return this.wallet.submitReceipt(u.id, id, dto); }

  @Post('deposits/:id/cancel') @HttpCode(200) @RequireActive()
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.wallet.cancelDeposit(u.id, id); }

  /** Uploads a receipt image or PDF. The file is checked by its real content, not its name. */
  @Post('receipts') @RequireActive()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  async upload(@CurrentUser() u: AuthUser, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Please choose a file.' });
    const saved = await this.storage.save(file.buffer, `receipts/${u.id}`);
    return { key: saved.key };
  }
}

@Controller('admin')
@Roles('SUPER_ADMIN')
export class AdminWalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get('deposits') list(@Query('status') status?: string) { return this.wallet.adminList(status); }
  @Get('deposits/:id') get(@Param('id', ParseUUIDPipe) id: string) { return this.wallet.adminGet(id); }

  @Post('deposits/:id/approve') @HttpCode(200)
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.wallet.approve(id, u, dto.note, ip); }

  @Post('deposits/:id/reject') @HttpCode(200)
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.wallet.reject(id, u, dto.note, ip); }

  @Get('payment-methods') methods() { return this.wallet.adminMethods(); }
  @Post('payment-methods') createMethod(@Body() dto: PaymentMethodDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.wallet.createMethod(dto, u, ip); }
  @Put('payment-methods/:id') updateMethod(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PaymentMethodDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.wallet.updateMethod(id, dto, u, ip); }
}
