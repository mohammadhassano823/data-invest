import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { hashPassword, verifyPassword } from '../auth/password';
import { AllowPasswordChange, ClientIp, CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { AuditService } from '../common/services/audit.service';
import { CryptoService } from '../common/services/crypto.service';
import { SettingsService } from '../common/services/settings.service';
import { TotpService } from '../common/services/totp.service';
import { PrismaService } from '../prisma/prisma.service';

class CodeDto { @IsString() @Matches(/^\d{6}$/, { message: 'The authenticator code has 6 digits.' }) code!: string; }
class DisableDto extends CodeDto { @IsString() @MaxLength(128) password!: string; }
class StaffDto {
  @IsEmail() email!: string;
  @Matches(/^\+\d{8,15}$/, { message: 'Enter a phone number such as +60123456789.' }) phone!: string;
  @IsIn(['SUPER_ADMIN', 'AUDITOR']) role!: 'SUPER_ADMIN' | 'AUDITOR';
}
class IpDto { @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(45, { each: true }) ips!: string[]; @IsString() @MinLength(5) @MaxLength(300) reason!: string; }

/** Sessions, login history and the authenticator app: for every logged-in person. */
@Controller('auth')
export class AccountSecurityController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly totp: TotpService, private readonly crypto: CryptoService) {}

  @Get('sessions')
  async sessions(@CurrentUser() u: AuthUser) {
    const rows = await this.prisma.session.findMany({ where: { userId: u.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastActiveAt: 'desc' } });
    return rows.map((s) => ({ id: s.id, device: s.device, ipAddress: s.ipAddress, startedAt: s.startedAt, lastActiveAt: s.lastActiveAt, current: s.id === u.sessionId }));
  }
  @Post('sessions/:id/revoke') @HttpCode(200)
  async revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @ClientIp() ip: string) {
    const r = await this.prisma.session.updateMany({ where: { id, userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (r.count === 0) throw new NotFoundException();
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'SESSION_REVOKED', recordType: 'Session', recordId: id, ipAddress: ip });
    return { ok: true };
  }
  @Post('sessions/revoke-others') @HttpCode(200)
  async revokeOthers(@CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const r = await this.prisma.session.updateMany({ where: { userId: u.id, revokedAt: null, id: { not: u.sessionId } }, data: { revokedAt: new Date() } });
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'SESSIONS_REVOKED_OTHERS', recordType: 'User', recordId: u.id, newValue: { count: r.count }, ipAddress: ip });
    return { ok: true, revoked: r.count };
  }
  /** Successful and failed logins of your own account, so you can spot someone else trying. */
  @Get('login-history')
  async history(@CurrentUser() u: AuthUser) {
    const rows = await this.prisma.auditLog.findMany({ where: { actorId: u.id, action: { in: ['AUTH_LOGIN', 'AUTH_LOGIN_FAILED', 'AUTH_LOCKED', 'AUTH_TOTP_FAILED'] } }, orderBy: { createdAt: 'desc' }, take: 30 });
    return rows.map((r) => ({ at: r.createdAt, ok: r.action === 'AUTH_LOGIN', event: r.action === 'AUTH_LOGIN' ? 'Signed in' : r.action === 'AUTH_LOCKED' ? 'Account locked after wrong passwords' : 'Failed attempt', ipAddress: r.ipAddress }));
  }

  @Get('2fa')
  async status(@CurrentUser() u: AuthUser) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    return { available: u.role === 'SUPER_ADMIN' || u.role === 'AUDITOR', enabled: !!me.totpEnabledAt };
  }
  @Post('2fa/setup') @HttpCode(200) @Roles('SUPER_ADMIN', 'AUDITOR')
  async setup(@CurrentUser() u: AuthUser) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (me.totpEnabledAt) throw new ConflictException({ code: 'ALREADY_ON', message: 'The authenticator app is already on. Turn it off first to set up a new phone.' });
    const secret = this.totp.newSecret();
    await this.prisma.user.update({ where: { id: u.id }, data: { totpSecretEnc: this.crypto.encrypt(secret), totpLastStep: null } });
    return { secret, uri: this.totp.uri(me.email, secret) };
  }
  @Post('2fa/enable') @HttpCode(200) @Roles('SUPER_ADMIN', 'AUDITOR')
  async enable(@CurrentUser() u: AuthUser, @Body() d: CodeDto, @ClientIp() ip: string) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (!me.totpSecretEnc || me.totpEnabledAt) throw new BadRequestException({ code: 'NOT_STARTED', message: 'Start the setup first.' });
    if (!(await this.totp.verifyLogin(me, d.code))) throw new BadRequestException({ code: 'BAD_TOTP', field: 'code', message: 'That code is wrong. Check the code in your app and try again.' });
    await this.prisma.user.update({ where: { id: u.id }, data: { totpEnabledAt: new Date() } });
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'TOTP_ENABLED', recordType: 'User', recordId: u.id, ipAddress: ip });
    return { ok: true };
  }
  @Post('2fa/disable') @HttpCode(200) @Roles('SUPER_ADMIN', 'AUDITOR')
  async disable(@CurrentUser() u: AuthUser, @Body() d: DisableDto, @ClientIp() ip: string) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (!me.totpEnabledAt) throw new BadRequestException({ code: 'NOT_ON', message: 'The authenticator app is not on.' });
    if (!(await verifyPassword(me.passwordHash, d.password))) throw new ForbiddenException({ code: 'BAD_PASSWORD', field: 'password', message: 'The password is wrong.' });
    if (!(await this.totp.verifyLogin(me, d.code))) throw new BadRequestException({ code: 'BAD_TOTP', field: 'code', message: 'That code is wrong or was already used.' });
    await this.prisma.user.update({ where: { id: u.id }, data: { totpEnabledAt: null, totpSecretEnc: null, totpLastStep: null } });
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'TOTP_DISABLED', recordType: 'User', recordId: u.id, ipAddress: ip });
    return { ok: true };
  }
}

/** Staff accounts and the office-network rule. Only a Super Admin changes these. */
@Controller('admin')
@Roles('SUPER_ADMIN')
export class StaffController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly settings: SettingsService) {}

  @Get('staff')
  async list() {
    const rows = await this.prisma.user.findMany({ where: { role: { in: ['SUPER_ADMIN', 'AUDITOR'] } }, orderBy: { createdAt: 'asc' } });
    return rows.map((r) => ({ id: r.id, email: r.email, phone: r.phone, role: r.role, status: r.status, twoFactor: !!r.totpEnabledAt, lastLoginAt: r.lastLoginAt }));
  }

  /** A second admin makes "two people must agree" possible. The temporary password is shown once and must be changed at first login. */
  @Post('staff') @HttpCode(200)
  async create(@CurrentUser() u: AuthUser, @Body() d: StaffDto, @ClientIp() ip: string) {
    const email = d.email.toLowerCase();
    if (await this.prisma.user.findFirst({ where: { OR: [{ email }, { phone: d.phone }] } })) throw new ConflictException({ code: 'EXISTS', message: 'That email or phone is already used by another account.' });
    const temp = `Tmp-${randomBytes(9).toString('base64url')}-9a`;
    const row = await this.prisma.user.create({ data: { email, phone: d.phone, role: d.role, passwordHash: await hashPassword(temp), mustChangePassword: true, emailVerifiedAt: new Date() } });
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'STAFF_CREATED', recordType: 'User', recordId: row.id, newValue: { email, role: d.role }, ipAddress: ip });
    return { id: row.id, email, role: d.role, temporaryPassword: temp, note: 'Give this password to the person in private. It is shown only once and must be changed at the first login.' };
  }
  @Post('staff/:id/disable') @HttpCode(200)
  async disable(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @ClientIp() ip: string) {
    if (id === u.id) throw new BadRequestException({ code: 'SELF', message: 'You cannot turn off your own account.' });
    const r = await this.prisma.user.updateMany({ where: { id, role: { in: ['SUPER_ADMIN', 'AUDITOR'] } }, data: { status: 'CLOSED' } });
    if (r.count === 0) throw new NotFoundException();
    await this.prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'STAFF_DISABLED', recordType: 'User', recordId: id, ipAddress: ip });
    return { ok: true };
  }

  @Get('security/ip-allowlist') async ips(@ClientIp() ip: string) { return { ips: await this.settings.get('security.adminIps'), yourIp: ip }; }
  /** The list must include the IP you are using now, so you cannot lock yourself out. An empty list means "any network". */
  @Post('security/ip-allowlist') @HttpCode(200)
  async setIps(@CurrentUser() u: AuthUser, @Body() d: IpDto, @ClientIp() ip: string) {
    const ips = [...new Set(d.ips.map((x) => x.trim()).filter(Boolean))];
    if (ips.length > 0 && !ips.includes(ip)) throw new BadRequestException({ code: 'LOCKOUT', message: `The list must include the address you are using now (${ip}), otherwise you would lock yourself out.` });
    await this.settings.set('security.adminIps', ips);
    await this.audit.log({ actorId: u.id, actorRole: u.role, action: 'ADMIN_IPS_CHANGED', recordType: 'Setting', recordId: 'security.adminIps', newValue: { ips }, reason: d.reason, ipAddress: ip });
    return { ips };
  }
}
void AllowPasswordChange;
