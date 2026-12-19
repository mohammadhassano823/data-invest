import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ClientIp, CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { Idempotent } from '../common/interceptors/idempotency.interceptor';
import { StorageService } from '../storage/storage.service';
import { EntryDto, ReverseDto, UnitDto } from './business.dto';
import { BusinessService } from './business.service';

@Controller('admin/business')
@Roles('SUPER_ADMIN')
export class AdminBusinessController {
  constructor(private readonly b: BusinessService, private readonly storage: StorageService) {}
  @Get('summary') summary(@Query('months') months?: string) { return this.b.summary({ months: months ? Number(months) : 6 }); }
  @Post('units') createUnit(@Body() d: UnitDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.b.saveUnit(null, d, u, ip); }
  @Put('units/:id') editUnit(@Param('id', ParseUUIDPipe) id: string, @Body() d: UnitDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.b.saveUnit(id, d, u, ip); }
  @Get('entries') entries(@Query('unitId') unitId?: string, @Query('month') month?: string, @Query('kind') kind?: string) { return this.b.entries({ unitId, month: /^\d{4}-\d{2}$/.test(month ?? '') ? month : undefined, kind }); }
  @Post('entries') @Idempotent() record(@Body() d: EntryDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.b.record(d, u, ip); }
  @Post('entries/:id/reverse') @HttpCode(200) reverse(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReverseDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.b.reverse(id, d, u, ip); }
  @Get('entries/:id/proof') async proof(@Param('id', ParseUUIDPipe) id: string) { return { url: this.storage.signedUrl(await this.b.proofKey(id)) }; }
}

/** What an investor or agent may see: totals per business unit and month, never the customers or the files. */
@Controller('business')
@Roles('INVESTOR', 'AGENT')
export class PublicBusinessController {
  constructor(private readonly b: BusinessService) {}
  @Get('overview') overview() { return this.b.summary({ months: 6, publicView: true }); }
}
