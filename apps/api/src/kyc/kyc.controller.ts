import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ClientIp, CurrentUser, RequireActive, Roles, type AuthUser } from '../common/decorators';
import { KycDecisionDto, SubmitKycDto } from './kyc.dto';
import { KycService } from './kyc.service';

@Controller('investor/kyc')
@Roles('INVESTOR')
export class InvestorKycController {
  constructor(private readonly kyc: KycService) {}

  @Get() status(@CurrentUser() u: AuthUser) { return this.kyc.status(u.id); }

  @Post('upload') @RequireActive()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  upload(@CurrentUser() u: AuthUser, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Please choose a file.' });
    return this.kyc.upload(u.id, file.buffer);
  }

  @Post() @HttpCode(200) @RequireActive()
  submit(@CurrentUser() u: AuthUser, @Body() dto: SubmitKycDto) { return this.kyc.submit(u.id, dto); }
}

@Controller('admin/kyc')
@Roles('SUPER_ADMIN')
export class AdminKycController {
  constructor(private readonly kyc: KycService) {}

  @Get() list(@Query('status') status?: string) { return this.kyc.list(status); }
  @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.kyc.get(id); }

  @Post(':id/approve') @HttpCode(200)
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() d: KycDecisionDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.kyc.approve(id, d.note, u, ip); }
  @Post(':id/reject') @HttpCode(200)
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() d: KycDecisionDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.kyc.reject(id, d.note, u, ip); }
  @Post(':id/resubmit') @HttpCode(200)
  resubmit(@Param('id', ParseUUIDPipe) id: string, @Body() d: KycDecisionDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.kyc.requestResubmission(id, d.note, u, ip); }
}
