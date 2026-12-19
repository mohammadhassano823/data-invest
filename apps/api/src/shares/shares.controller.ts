import { DividendsService } from './dividends.service';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ShareDocsService } from './share-docs.service';
import { ClientIp, CurrentUser, Public, RequireActive, Roles, type AuthUser } from '../common/decorators';
import { Idempotent } from '../common/interceptors/idempotency.interceptor';
import { CreateShareOrderDto, ShareCategoryDto, ShareDecisionDto, SharePriceDto, SharesSwitchDto, DeclareDividendDto } from './shares.dto';
import { SharesService } from './shares.service';

@Controller('investor')
@Roles('INVESTOR')
export class InvestorSharesController {
  constructor(private readonly s: SharesService, private readonly d: DividendsService, private readonly docs: ShareDocsService) {}

  @Get('shares/certificates/:no') async certificate(@CurrentUser() u: AuthUser, @Param('no') no: string, @Res() res: Response) {
    const r = await this.docs.certificate(u.id, no);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${r.fileName}"`, 'Cache-Control': 'no-store' }).send(r.pdf);
  }
  @Get('shares/statement') async statement(@CurrentUser() u: AuthUser, @Res() res: Response) {
    const r = await this.docs.statement(u.id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${r.fileName}"`, 'Cache-Control': 'no-store' }).send(r.pdf);
  }

  @Get('shares/status') status() { return this.s.status(); }
  @Get('shares/classes') classes() { return this.s.openCategories(); }
  @Post('share-orders') @RequireActive() @Idempotent() create(@CurrentUser() u: AuthUser, @Body() d: CreateShareOrderDto) { return this.s.createOrder(u.id, d); }
  @Get('share-orders') orders(@CurrentUser() u: AuthUser) { return this.s.myOrders(u.id); }
  @Post('share-orders/:id/cancel') @HttpCode(200) @RequireActive() cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.cancel(u.id, id); }
  @Get('dividends') myDividends(@CurrentUser() u: AuthUser) { return this.d.mine(u.id); }
  @Get('shareholdings') holdings(@CurrentUser() u: AuthUser) { return this.s.myHoldings(u.id); }
}

@Controller('admin')
@Roles('SUPER_ADMIN')
export class AdminSharesController {
  constructor(private readonly s: SharesService, private readonly d: DividendsService, private readonly docs: ShareDocsService) {}

  @Get('share-register.csv') async registerCsv(@Res() res: Response) {
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="share-register.csv"', 'Cache-Control': 'no-store' }).send(await this.docs.registerCsv());
  }
  @Get('share-classes/:id/prices') prices(@Param('id', ParseUUIDPipe) id: string) { return this.docs.priceHistory(id); }

  @Get('shares/status') status() { return this.s.status(); }
  @Post('shares/switch') @HttpCode(200) switch(@Body() d: SharesSwitchDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.setEnabled(d.enabled, d.reason, u, ip); }

  @Get('share-classes') classes() { return this.s.adminCategories(); }
  @Post('share-classes') create(@Body() d: ShareCategoryDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.createCategory(d, u, ip); }
  @Put('share-classes/:id') update(@Param('id', ParseUUIDPipe) id: string, @Body() d: ShareCategoryDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.updateCategory(id, d, u, ip); }
  @Post('share-classes/:id/price') @HttpCode(200) price(@Param('id', ParseUUIDPipe) id: string, @Body() d: SharePriceDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.changePrice(id, d, u, ip); }

  @Get('share-orders') orders(@Query('status') status?: string) { return this.s.adminOrders(status); }
  @Post('share-orders/:id/approve') @HttpCode(200) approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.approve(id, u, ip); }
  @Post('share-orders/:id/reject') @HttpCode(200) reject(@Param('id', ParseUUIDPipe) id: string, @Body() d: ShareDecisionDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.s.reject(id, d.note, u, ip); }

  @Get('dividends') dividends() { return this.d.list(); }
  @Post('dividends') @HttpCode(200) declare(@Body() b: DeclareDividendDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.d.declare(b, u, ip); }
  @Post('dividends/:id/pay') @HttpCode(200) payDividend(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.d.pay(id, u, ip); }

  @Get('share-register') register() { return this.s.register(); }
  @Get('shareholders') holders() { return this.s.shareholders(); }
}

@Controller('public')
export class PublicSharesController {
  constructor(private readonly docs: ShareDocsService) {}
  @Public() @Get('shares') info() { return this.docs.publicInfo(); }
}
