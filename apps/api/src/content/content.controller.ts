import { BadRequestException, Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';
import type { Response } from 'express';
import { ClientIp, CurrentUser, Public, Roles, type AuthUser } from '../common/decorators';
import { ContentService } from './content.service';
import { REPORT_NAMES, StatsService } from './stats.service';

const TYPES = ['TERMS', 'PRIVACY', 'RISK_DISCLOSURE', 'INVESTOR_AGREEMENT'] as const;
type LegalType = (typeof TYPES)[number];
const file = (f?: { buffer: Buffer }) => { if (!f) throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Please choose a file.' }); return f.buffer; };
const upload = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }));

class ContactDto {
  @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsEmail() email!: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsString() @MinLength(10) @MaxLength(4000) message!: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string; // hidden field: only bots fill it
  @IsOptional() @IsString() @MaxLength(200) token?: string; // given by GET /public/contact-token when the form opens
}
class PageDto {
  @IsString() @MinLength(2) @MaxLength(150) title!: string;
  @IsArray() sections!: unknown[];
  @IsOptional() @IsString() @MaxLength(70) seoTitle?: string;
  @IsOptional() @IsString() @MaxLength(170) seoDescription?: string;
}
class FaqDto {
  @IsString() @MinLength(2) @MaxLength(80) category!: string;
  @IsString() @MinLength(5) @MaxLength(300) question!: string;
  @IsString() @MinLength(2) @MaxLength(4000) answer!: string;
  @IsOptional() @IsInt() @Min(0) position?: number;
  @IsOptional() @IsBoolean() visible?: boolean;
}
class BannerDto {
  @IsString() @MinLength(2) @MaxLength(150) title!: string;
  @IsOptional() @IsString() @MaxLength(300) link?: string;
  @IsOptional() @IsString() @MaxLength(300) imageKey?: string;
  @IsOptional() @IsInt() @Min(0) position?: number;
  @IsOptional() @IsBoolean() visible?: boolean;
}
class LegalDto {
  @IsIn(TYPES as unknown as string[]) type!: LegalType;
  @IsString() @MinLength(3) @MaxLength(150) title!: string;
  @IsString() @MinLength(20) @MaxLength(200000) text!: string;
}
class AnnouncementDto {
  @IsString() @MinLength(3) @MaxLength(150) title!: string;
  @IsString() @MinLength(3) @MaxLength(4000) message!: string;
  @IsIn(['ALL', 'INVESTORS', 'AGENTS']) audience!: 'ALL' | 'INVESTORS' | 'AGENTS';
  @IsOptional() @IsBoolean() sendEmail?: boolean;
  @IsOptional() @IsBoolean() sendPush?: boolean;
  @IsOptional() @IsDateString() scheduledAt?: string;
}
class ComplianceUploadDto {
  @IsString() @Matches(/^[A-Z_]{3,50}$/, { message: 'Choose a document type.' }) type!: string;
  @IsOptional() @IsDateString() expiresOn?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
class DecideDto { @IsOptional() @IsString() @MaxLength(500) note?: string; }
class DeviceDto { @IsString() @MinLength(10) @MaxLength(300) token!: string; @IsIn(['ios', 'android']) platform!: string; }
class AcceptDto { @IsArray() @ArrayNotEmpty() @IsString({ each: true }) documentIds!: string[]; }
class ReportQ {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsString() planId?: string;
  @IsOptional() @IsString() agentId?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsIn(['json', 'csv', 'xlsx']) format?: 'json' | 'csv' | 'xlsx';
}

/** Public website data. No login needed; nothing private is returned. */
@Controller('public')
export class PublicContentController {
  constructor(private readonly c: ContentService) {}
  @Public() @Get('site') site() { return this.c.site(); }
  @Public() @Get('pages/:slug') page(@Param('slug') slug: string) { return this.c.publicPage(slug); }
  @Public() @Get('app-config') appConfig() { return this.c.appConfig(); }
  @Public() @Get('faqs') faqs() { return this.c.publicFaqs(); }
  @Public() @Get('legal/:type') legal(@Param('type') type: string) {
    const t = type.toUpperCase().replace(/-/g, '_');
    if (!TYPES.includes(t as LegalType)) throw new BadRequestException({ code: 'VALIDATION', message: 'Unknown document.' });
    return this.c.publicLegal(t as LegalType);
  }
  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Get('contact-token') contactToken() { return this.c.contactToken(); }
  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('contact') @HttpCode(200) contact(@Body() d: ContactDto) { return this.c.enquire(d); }
}

/** Any logged-in user: announcements and new-version acceptance. */
@Controller()
export class MeContentController {
  constructor(private readonly c: ContentService) {}
  @Get('me/legal-status') async legal(@CurrentUser() u: AuthUser) { const p = await this.c.legalPending(u.id); return { pending: p, mustAccept: p.length > 0 }; }
  @Post('me/accept-legal') @HttpCode(200) accept(@CurrentUser() u: AuthUser, @Body() d: AcceptDto, @ClientIp() ip: string) { return this.c.acceptLegal(u.id, d.documentIds, ip); }
  @Post('me/device-token') @HttpCode(200) device(@CurrentUser() u: AuthUser, @Body() d: DeviceDto) { return this.c.saveDevice(u.id, d.token, d.platform); }
  @Post('me/device-token/remove') @HttpCode(200) removeDevice(@CurrentUser() u: AuthUser, @Body() d: DeviceDto) { return this.c.removeDevice(u.id, d.token); }
  @Get('announcements') @Roles('INVESTOR', 'AGENT') list(@CurrentUser() u: AuthUser) { return this.c.visibleAnnouncements(u.role as 'INVESTOR' | 'AGENT'); }
}

@Controller('admin')
@Roles('SUPER_ADMIN')
export class AdminContentController {
  constructor(private readonly c: ContentService, private readonly stats: StatsService) {}

  // overview
  @Get('dashboard') dashboard(@Query('from') from?: string, @Query('to') to?: string) { return this.stats.dashboard(from, to); }
  @Get('approvals') approvals(@Query('type') type?: string) { return this.stats.approvals(type); }
  @Get('badges') badges() { return this.stats.badges(); }

  // website pages
  @Get('content/pages') pages() { return this.c.pages(); }
  @Get('content/pages/:slug') page(@Param('slug') slug: string) { return this.c.page(slug); }
  @Get('content/pages/:slug/preview') preview(@Param('slug') slug: string) { return this.c.publicPage(slug, true); }
  @Put('content/pages/:slug') save(@Param('slug') slug: string, @Body() d: PageDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.saveDraft(slug, d, u, ip); }
  @Post('content/pages/:slug/publish') @HttpCode(200) publish(@Param('slug') slug: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.publishPage(slug, u, ip); }
  @Post('content/pages/:slug/hide') @HttpCode(200) hide(@Param('slug') slug: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.hidePage(slug, u, ip); }
  @Post('content/image') @upload() image(@UploadedFile() f?: { buffer: Buffer }) { return this.c.saveImage(file(f)); }

  @Get('content/faqs') faqs() { return this.c.adminFaqs(); }
  @Post('content/faqs') addFaq(@Body() d: FaqDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.saveFaq(null, d, u, ip); }
  @Put('content/faqs/:id') editFaq(@Param('id', ParseUUIDPipe) id: string, @Body() d: FaqDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.saveFaq(id, d, u, ip); }
  @Get('content/banners') banners() { return this.c.adminBanners(); }
  @Post('content/banners') addBanner(@Body() d: BannerDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.saveBanner(null, d, u, ip); }
  @Put('content/banners/:id') editBanner(@Param('id', ParseUUIDPipe) id: string, @Body() d: BannerDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.saveBanner(id, d, u, ip); }

  // legal documents
  @Get('legal') legalList() { return this.c.legalList(); }
  @Post('legal') legalDraft(@Body() d: LegalDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.legalDraft(d, u, ip); }
  @Post('legal/:id/publish') @HttpCode(200) legalPublish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.legalPublish(id, u, ip); }

  // enquiries and announcements
  @Get('enquiries') enquiries(@Query('handled') handled?: string) { return this.c.enquiries(handled); }
  @Post('enquiries/:id/handled') @HttpCode(200) handled(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.handleEnquiry(id, u, ip); }
  @Get('announcements') announcements() { return this.c.announcements(); }
  @Post('announcements') sendAnnouncement(@Body() d: AnnouncementDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.createAnnouncement(d, u, ip); }

  // compliance
  @Get('compliance') compliance() { return this.c.compliance(); }
  @Post('compliance') @upload() uploadCompliance(@UploadedFile() f: { buffer: Buffer } | undefined, @Body() d: ComplianceUploadDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.uploadCompliance(file(f), d, u, ip); }
  @Post('compliance/:id/approve') @HttpCode(200) approveDoc(@Param('id', ParseUUIDPipe) id: string, @Body() d: DecideDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.decideCompliance(id, true, d.note, u, ip); }
  @Post('compliance/:id/reject') @HttpCode(200) rejectDoc(@Param('id', ParseUUIDPipe) id: string, @Body() d: DecideDto, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.decideCompliance(id, false, d.note, u, ip); }
  @Get('compliance/:id/file') docFile(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.complianceFile(id, u, ip); }

  // settings helpers
  @Post('settings/logo') @upload() logo(@UploadedFile() f: { buffer: Buffer } | undefined, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { return this.c.saveLogo(file(f), u, ip); }
  @Post('settings/test-email') @HttpCode(200) test(@CurrentUser() u: AuthUser) { return this.c.testEmail(u.id); }

  // reports
  @Get('report-list') list() { return REPORT_NAMES; }
  @Get('report/:name')
  @Header('Cache-Control', 'private, no-store')
  async report(@Param('name') name: string, @Query() q: ReportQ, @Res({ passthrough: true }) res: Response) {
    const r = await this.stats.report(name, q);
    if (q.format === 'csv') { res.type('text/csv; charset=utf-8').attachment(`${name}.csv`); return this.stats.csv(r); }
    if (q.format === 'xlsx') { res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(`${name}.xlsx`); return new (await import('@nestjs/common')).StreamableFile(await this.stats.xlsx(r)); }
    return r;
  }
}
