import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ClientIp, CurrentUser, Public, Roles, type AuthUser } from '../common/decorators';
import { PlanDto, PlanStatusDto, PreviewDto } from './plans.dto';
import { PlansService } from './plans.service';

@Controller('plans')
export class PublicPlansController {
  constructor(private readonly plans: PlansService) {}

  /** Real plans are shown only to people who are logged in. The public website shows an example plan only. */
  @Get()
  list() { return this.plans.publicList(); }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) { return this.plans.publicGet(id); }

  @Post(':id/preview') @HttpCode(200)
  preview(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PreviewDto) { return this.plans.preview(id, dto); }
}

@Controller('admin/plans')
@Roles('SUPER_ADMIN')
export class AdminPlansController {
  constructor(private readonly plans: PlansService) {}

  @Get() list() { return this.plans.adminList(); }
  @Post('schedule-preview') @HttpCode(200) schedulePreview(@Body() dto: PlanDto) { return this.plans.schedulePreview(dto); }
  @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.plans.adminGet(id); }
  @Post(':id/copy') @HttpCode(200) copy(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.plans.copy(id, u, ip); }
  @Post(':id/daily-copy') @HttpCode(200) dailyCopy(@Param('id', ParseUUIDPipe) id: string, @Body() body: { day?: string }, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.plans.dailyCopy(id, body?.day, u, ip); }
  @Delete(':id') remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.plans.remove(id, u, ip); }

  @Post()
  create(@Body() dto: PlanDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.plans.create(dto, u, ip); }

  @Patch(':id/draft')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PlanDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.plans.updateDraft(id, dto, u, ip); }

  @Post(':id/publish') @HttpCode(200)
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.plans.publish(id, u, ip); }

  @Post(':id/new-version') @HttpCode(200)
  newVersion(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.plans.newVersion(id, u, ip); }

  @Post(':id/status') @HttpCode(200)
  status(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PlanStatusDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.plans.setStatus(id, dto.status, dto.reason, u, ip); }
}
