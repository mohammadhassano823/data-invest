import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { IsBoolean, IsDefined, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { ClientIp, CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { SupportService } from './support.service';

class OpenDto {
  @IsString() @MinLength(3) @MaxLength(150) subject!: string;
  @IsString() @MinLength(5) @MaxLength(4000) message!: string;
  @IsIn(['SUPPORT', 'COMPLAINT', 'PAYMENT']) category!: 'SUPPORT' | 'COMPLAINT' | 'PAYMENT';
  @IsOptional() @IsString() @MaxLength(40) relatedType?: string;
  @IsOptional() @IsString() @MaxLength(60) relatedId?: string;
}
class StartDto { @IsUUID() userId!: string; @IsString() @MinLength(3) @MaxLength(150) subject!: string; @IsString() @MinLength(2) @MaxLength(4000) message!: string; }
class MsgDto { @IsString() @MinLength(2) @MaxLength(4000) message!: string; }
class ReportDto { @IsString() @MinLength(3) @MaxLength(150) title!: string; @IsString() @MinLength(10) @MaxLength(8000) summary!: string; }
class SettingDto { @IsString() key!: string; @IsDefined() value!: string | number; @IsString() @MinLength(5) @MaxLength(300) reason!: string; }
class ConfirmDto { @IsBoolean() confirm!: boolean; }
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Any logged-in person: ask for help, make a complaint, see their own data, ask to close the account. */
@Controller()
export class SupportController {
  constructor(private readonly s: SupportService) {}
  @Post('support/tickets') open(@CurrentUser() u: AuthUser, @Body() d: OpenDto) {
    if (d.category === 'PAYMENT' && u.role !== 'INVESTOR') throw new ForbiddenException({ code: 'INVESTORS_ONLY', message: 'Only investors can ask for payment details.' });
    return this.s.open(u.id, d);
  }
  @Get('support/tickets') mine(@CurrentUser() u: AuthUser) { return this.s.mine(u.id); }
  @Get('support/tickets/:id') one(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.thread(id, u.id); }
  @Post('support/tickets/:id/messages') @HttpCode(200) reply(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: MsgDto) { return this.s.reply(id, u, d.message, false); }

  @Get('me/data-export') exportMine(@CurrentUser() u: AuthUser) { return this.s.exportMine(u.id); }
  @Post('me/close-account') @HttpCode(200) close(@CurrentUser() u: AuthUser, @Body() _d: ConfirmDto) { return this.s.requestClosure(u.id); }

  @Get('reports') @Roles('INVESTOR') reports() { return this.s.reports(true); }
  @Post('investor/investments/:id/cooling-off') @HttpCode(200) @Roles('INVESTOR')
  cooling(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.coolingOff(u.id, id); }
}

@Controller('admin')
@Roles('SUPER_ADMIN')
export class AdminSupportController {
  constructor(private readonly s: SupportService) {}
  @Get('tickets') list(@Query('status') status?: string, @Query('category') category?: string) { return this.s.adminList(status, category); }
  @Post('tickets/new') @HttpCode(200) start(@CurrentUser() u: AuthUser, @Body() d: StartDto, @ClientIp() ip: string) { return this.s.adminStart(u, d, ip); }
  @Get('tickets/:id') one(@Param('id', ParseUUIDPipe) id: string) { return this.s.thread(id, null); }
  @Post('tickets/:id/reply') @HttpCode(200) reply(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: MsgDto) { return this.s.reply(id, u, d.message, true); }
  @Post('tickets/:id/close') @HttpCode(200) close(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.close(id, u); }

  @Get('reports') reports() { return this.s.reports(false); }
  @Get('reports/preview/:month') preview(@Param('month') month: string) { return this.s.figures(month.match(MONTH) ? month : new Date().toISOString().slice(0, 7)); }
  @Put('reports/:month') save(@CurrentUser() u: AuthUser, @Param('month') month: string, @Body() d: ReportDto) { return this.s.saveReport(month.match(MONTH) ? month : new Date().toISOString().slice(0, 7), d, u); }
  @Post('reports/:month/publish') @HttpCode(200) publish(@CurrentUser() u: AuthUser, @Param('month') month: string, @ClientIp() ip: string) { return this.s.publishReport(month, u, ip); }

  @Get('reconciliation') recon() { return this.s.reconciliations(); }
  @Post('reconciliation/run') @HttpCode(200) run() { return this.s.reconcile(); }

  @Get('settings') settings() { return this.s.allSettings(); }
  @Post('settings') @HttpCode(200) change(@CurrentUser() u: AuthUser, @Body() d: SettingDto, @ClientIp() ip: string) { return this.s.changeSetting(d.key, d.value, d.reason, u, ip); }

  @Get('closure-requests') queue() { return this.s.closureQueue(); }
  @Post('closure-requests/:userId/complete') @HttpCode(200) done(@CurrentUser() u: AuthUser, @Param('userId', ParseUUIDPipe) id: string, @ClientIp() ip: string) { return this.s.completeClosure(id, u, ip); }
}
void Matches;
