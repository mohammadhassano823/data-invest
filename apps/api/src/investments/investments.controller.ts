import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ClientIp, CurrentUser, RequireActive, Roles, type AuthUser } from '../common/decorators';
import { Idempotent } from '../common/interceptors/idempotency.interceptor';
import { CreateInvestmentDto, InvestmentDecisionDto } from './investments.dto';
import { InvestmentsService } from './investments.service';

@Controller('investor/investments')
@Roles('INVESTOR')
export class InvestorInvestmentsController {
  constructor(private readonly inv: InvestmentsService) {}

  @Post() @RequireActive() @Idempotent()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateInvestmentDto, @ClientIp() ip: string) { return this.inv.create(u.id, dto, ip); }

  @Get() list(@CurrentUser() u: AuthUser) { return this.inv.mine(u.id); }
  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.inv.myOne(u.id, id); }

  @Post(':id/cancel') @HttpCode(200) @RequireActive()
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.inv.cancel(u.id, id); }
}

@Controller('admin/investments')
@Roles('SUPER_ADMIN')
export class AdminInvestmentsController {
  constructor(private readonly inv: InvestmentsService) {}

  @Get() list(@Query('status') status?: string) { return this.inv.adminList(status); }
  @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.inv.adminGet(id); }

  @Post(':id/approve') @HttpCode(200)
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.inv.approve(id, u, ip); }

  @Post(':id/reject') @HttpCode(200)
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: InvestmentDecisionDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.inv.reject(id, u, dto.note, ip); }

  /** Runs the daily maturity job by hand (the schedule runs it every night). */
  @Post('run-daily') @HttpCode(200)
  runDaily() { return this.inv.runDaily(); }
}
