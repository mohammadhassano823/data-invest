import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ClientIp, CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { Idempotent } from '../common/interceptors/idempotency.interceptor';
import { StorageService } from '../storage/storage.service';
import { AllocateDto, CapitalDto, ProfitReceiptDto, ReasonDto } from './returns.dto';
import { ReturnsService } from './returns.service';

@Controller('admin')
@Roles('SUPER_ADMIN')
export class AdminReturnsController {
  constructor(private readonly svc: ReturnsService, private readonly storage: StorageService) {}

  /** Proof files (bank statements, receipts) for profit and capital records. */
  @Post('proofs')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  async proof(@UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Please choose a file.' });
    return { key: (await this.storage.save(file.buffer, 'proofs')).key };
  }

  @Get('profit-receipts') receipts() { return this.svc.receipts(); }
  @Post('profit-receipts') @Idempotent()
  record(@Body() dto: ProfitReceiptDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.svc.recordReceipt(dto, u, ip); }

  @Get('returns') list(@Query('status') status?: string) { return this.svc.list(status); }
  @Get('returns/:id') get(@Param('id', ParseUUIDPipe) id: string) { return this.svc.get(id); }

  @Post('returns/:id/allocate') @HttpCode(200)
  allocate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AllocateDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.svc.allocate(id, dto, u, ip); }
  @Post('returns/:id/hold') @HttpCode(200)
  hold(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.svc.hold(id, dto.reason, u, ip); }
  @Post('returns/:id/approve') @HttpCode(200)
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.svc.approve(id, u, ip); }
  @Post('returns/:id/pay') @HttpCode(200)
  pay(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.svc.pay(id, u, ip); }

  @Get('capital') capital() { return this.svc.capitalSummary(); }
  @Post('capital/send') @HttpCode(200) @Idempotent()
  send(@Body() dto: CapitalDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.svc.moveCapital('SENT_TO_BUSINESS', dto, u, ip); }
  @Post('capital/receive') @HttpCode(200) @Idempotent()
  receive(@Body() dto: CapitalDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.svc.moveCapital('RECEIVED_FROM_BUSINESS', dto, u, ip); }
}
