import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus,
  Injectable, NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { env } from '../config/env';
import { Prisma, type User } from '../generated/prisma/client';
import type { LegalDocType, Role } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/services/audit.service';
import { CryptoService } from '../common/services/crypto.service';
import { OtpService } from '../common/services/otp.service';
import { TotpService } from '../common/services/totp.service';
import { SettingsService } from '../common/services/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { DUMMY_HASH, hashPassword, passwordProblem, verifyPassword } from './password';
import type { AgentApplyDto, ChangePasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from './dto/auth.dto';

export interface Ctx {
  ip: string;
  device: string;
}

const ACCESS_TTL_SECONDS = 15 * 60;
const BAD_LOGIN = { code: 'BAD_CREDENTIALS', message: 'The email or password is not correct.' };

const isStaff = (r: string) => r === 'SUPER_ADMIN' || r === 'AUDITOR';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly otp: OtpService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly totp: TotpService,
  ) {}

  // ───────────── Registration ─────────────

  private checkPasswords(password: string, confirm: string, email: string) {
    if (password !== confirm) throw new BadRequestException({ code: 'VALIDATION', field: 'confirmPassword', message: 'The two passwords do not match.' });
    const problem = passwordProblem(password, email);
    if (problem) throw new BadRequestException({ code: 'WEAK_PASSWORD', field: 'password', message: problem });
  }

  /** The latest published version of each legal document the user must accept. */
  private async legalVersions(types: LegalDocType[]) {
    const docs: { id: string; type: LegalDocType }[] = [];
    for (const type of types) {
      const doc = await this.prisma.legalDocument.findFirst({
        where: env.isProduction ? { type, status: 'PUBLISHED' } : { type },
        orderBy: { version: 'desc' },
      });
      if (!doc) {
        throw new ServiceNotReady(`The ${type.toLowerCase().replace('_', ' ')} document is not published yet.`);
      }
      docs.push({ id: doc.id, type });
    }
    return docs;
  }

  private async assertNewIdentity(email: string, phone: string) {
    const clash = await this.prisma.user.findFirst({ where: { OR: [{ email }, { phone }] }, select: { email: true } });
    if (clash) {
      const field = clash.email === email ? 'email' : 'phone';
      throw new ConflictException({ code: 'ALREADY_REGISTERED', field, message: `This ${field} is already registered. Please log in or use a different ${field}.` });
    }
  }

  async register(dto: RegisterDto, ctx: Ctx) {
    if (!dto.acceptTerms || !dto.acceptPrivacy || !dto.acceptRisk) {
      throw new BadRequestException({ code: 'CONSENT_REQUIRED', message: 'You must accept the terms, privacy policy and risk disclosure to register.' });
    }
    this.checkPasswords(dto.password, dto.confirmPassword, dto.email);
    await this.assertNewIdentity(dto.email, dto.phone);
    const docs = await this.legalVersions(['TERMS', 'PRIVACY', 'RISK_DISCLOSURE']);

    // Referral code: an invalid code shows a message and the user can continue without it.
    let agentId: string | null = null;
    let referralNote: string | null = null;
    const codeRequired = await this.settings.get('registration.requireAgentCode');
    if (codeRequired && !dto.referralCode?.trim() && dto.noAgent !== true) {
      throw new BadRequestException({ code: 'AGENT_CODE_REQUIRED', field: 'referralCode', message: 'Please enter your agent\'s registration code, or choose that no agent referred you.' });
    }
    if (dto.referralCode) {
      const agent = await this.prisma.agent.findFirst({
        where: { referralCode: dto.referralCode.trim().toUpperCase(), status: 'APPROVED', user: { status: 'ACTIVE' } },
      });
      if (agent) agentId = agent.id;
      else if (codeRequired) throw new BadRequestException({ code: 'AGENT_CODE_INVALID', field: 'referralCode', message: 'This registration code is not valid. Please check it with your agent.' });
      else referralNote = 'The referral code was not valid, so your account was created without it.';
    }

    const passwordHash = await hashPassword(dto.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email: dto.email, phone: dto.phone, passwordHash, role: 'INVESTOR',
          investor: {
            create: {
              fullName: dto.fullName, country: dto.country.toUpperCase(), agentId,
              referredByCode: agentId ? dto.referralCode?.toUpperCase() : null,
            },
          },
        },
      });
      await tx.consent.createMany({ data: docs.map((d) => ({ userId: u.id, documentId: d.id, ipAddress: ctx.ip })) });
      return u;
    }).catch((e) => {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({ code: 'ALREADY_REGISTERED', message: 'This email or phone is already registered.' });
      }
      throw e;
    });

    await this.audit.log({ actorId: user.id, actorRole: 'INVESTOR', action: 'AUTH_REGISTER', recordType: 'User', recordId: user.id, ipAddress: ctx.ip });
    await this.tellAdmins('New investor registered', `${dto.fullName} created an account. Email: ${user.email}. Phone: ${user.phone}.${agentId ? ' They used an agent registration code.' : ' No agent referred them.'}`, '/admin/investors');
    if (agentId) await this.tellAgent(agentId, 'New customer registered with your code', `${dto.fullName} created an account using your registration code.`, '/agent/investors');
    const otp = await this.otp.issue({ purpose: 'EMAIL_VERIFY', email: user.email, userId: user.id });
    return { message: 'Account created. Enter the 6-digit code we emailed you to verify your email.', referralNote, ...otp };
  }

  async applyAgent(dto: AgentApplyDto, ctx: Ctx) {
    if (!dto.acceptTerms) throw new BadRequestException({ code: 'CONSENT_REQUIRED', message: 'You must accept the terms to apply.' });
    this.checkPasswords(dto.password, dto.confirmPassword, dto.email);
    await this.assertNewIdentity(dto.email, dto.phone);
    // An agent can be recruited by another approved agent, using that agent's code.
    let recruiterId: string | undefined;
    if (dto.recruiterCode?.trim()) {
      const rec = await this.prisma.agent.findFirst({ where: { referralCode: dto.recruiterCode.trim().toUpperCase(), status: 'APPROVED', user: { status: 'ACTIVE' } }, select: { id: true } });
      if (!rec) throw new BadRequestException({ code: 'RECRUITER_CODE_INVALID', field: 'recruiterCode', message: 'This recruiter code is not valid. Please check it with the agent who invited you.' });
      recruiterId = rec.id;
    }
    const docs = await this.legalVersions(['TERMS']);
    const passwordHash = await hashPassword(dto.password);

    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email: dto.email, phone: dto.phone, passwordHash, role: 'AGENT',
          agent: { create: { fullName: dto.fullName, country: dto.country.toUpperCase(), experienceNote: dto.experienceNote, businessName: dto.businessName, ssmNumber: dto.ssmNumber, businessAddress: dto.businessAddress, recruitedByAgentId: recruiterId } },
        },
      });
      await tx.consent.createMany({ data: docs.map((d) => ({ userId: u.id, documentId: d.id, ipAddress: ctx.ip })) });
      return u;
    });
    await this.audit.log({ actorId: user.id, actorRole: 'AGENT', action: 'AGENT_APPLIED', recordType: 'User', recordId: user.id, newValue: recruiterId ? { recruiter: recruiterId } : undefined, ipAddress: ctx.ip });
    if (recruiterId) await this.tellAgent(recruiterId, 'An agent applied with your code', `${dto.fullName} applied to become an agent using your registration code.`, '/agent/referral');
    const otp = await this.otp.issue({ purpose: 'EMAIL_VERIFY', email: user.email, userId: user.id });
    return { message: 'Application received. Verify your email, then wait for admin approval.', ...otp };
  }

  async verifyEmail(email: string, code: string, ctx: Ctx) {
    const { userId } = await this.otp.verify({ purpose: 'EMAIL_VERIFY', email, code });
    const user = await this.prisma.user.findFirst({ where: { id: userId ?? undefined, email } });
    if (!user) throw new BadRequestException({ code: 'OTP_INVALID', message: 'That code is wrong or has expired. Please ask for a new code.' });
    if (!user.emailVerifiedAt) {
      await this.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
      await this.audit.log({ actorId: user.id, actorRole: user.role, action: 'AUTH_EMAIL_VERIFIED', recordType: 'User', recordId: user.id, ipAddress: ctx.ip });
    }
    return { message: 'Email verified. You can log in now.' };
  }

  async resendOtp(email: string, purpose: 'EMAIL_VERIFY' | 'LOGIN') {
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Same reply whether or not the account exists.
    if (user && ((purpose === 'EMAIL_VERIFY' && !user.emailVerifiedAt) || (purpose === 'LOGIN' && isStaff(user.role)))) {
      return this.otp.issue({ purpose, email, userId: user.id });
    }
    return { resendAfterSeconds: await this.settings.get('security.otpResendSeconds'), validMinutes: await this.settings.get('security.otpMinutes') };
  }

  // ───────────── Login ─────────────

  private async lockMessage(until: Date) {
    const mins = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
    return `Too many wrong attempts. This account is locked. Please try again in ${mins} ${mins === 1 ? 'minute' : 'minutes'}, or contact support.`;
  }

  async login(dto: LoginDto, ctx: Ctx) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      await verifyPassword(DUMMY_HASH, dto.password); // keep timing equal
      throw new UnauthorizedException(BAD_LOGIN);
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new HttpException({ code: 'ACCOUNT_LOCKED', message: await this.lockMessage(user.lockedUntil), lockedUntil: user.lockedUntil }, HttpStatus.LOCKED);
    }

    const ok = await verifyPassword(user.passwordHash, dto.password);
    if (!ok) {
      const maxTries = await this.settings.get('security.loginMaxTries');
      const lockMinutes = await this.settings.get('security.lockMinutes');
      const failed = user.failedLogins + 1;
      const lock = failed >= maxTries ? new Date(Date.now() + lockMinutes * 60_000) : null;
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: lock ? 0 : failed, lockedUntil: lock } });
      await this.audit.log({ actorId: user.id, actorRole: user.role, action: lock ? 'AUTH_LOCKED' : 'AUTH_LOGIN_FAILED', recordType: 'User', recordId: user.id, ipAddress: ctx.ip });
      if (lock) throw new HttpException({ code: 'ACCOUNT_LOCKED', message: await this.lockMessage(lock), lockedUntil: lock }, HttpStatus.LOCKED);
      throw new UnauthorizedException({ ...BAD_LOGIN, triesLeft: maxTries - failed });
    }

    if (user.status === 'CLOSED') {
      throw new ForbiddenException({ code: 'ACCOUNT_CLOSED', message: 'This account is closed. Please contact support if this is a mistake.' });
    }

    // Super Admin always needs an OTP (section 7.1). Only the developer TEST_MODE (impossible in production) skips it.
    // Staff with an authenticator app use it instead of the emailed code (it also works without email).
    if (isStaff(user.role) && user.totpEnabledAt) {
      if (!dto.totp) return { totpRequired: true };
      if (!(await this.totp.verifyLogin(user, dto.totp))) {
        const maxTries = await this.settings.get('security.loginMaxTries');
        const lockMinutes = await this.settings.get('security.lockMinutes');
        const failed = user.failedLogins + 1;
        const lock = failed >= maxTries ? new Date(Date.now() + lockMinutes * 60_000) : null;
        await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: lock ? 0 : failed, lockedUntil: lock } });
        await this.audit.log({ actorId: user.id, actorRole: user.role, action: 'AUTH_TOTP_FAILED', recordType: 'User', recordId: user.id, ipAddress: ctx.ip });
        throw new UnauthorizedException({ code: 'BAD_TOTP', message: 'That authenticator code is wrong or was already used. Wait for the next code and try again.' });
      }
      return this.startSession(user, ctx);
    }
    if (isStaff(user.role) && !env.testMode && (await this.settings.get('security.staffLoginOtp')) !== false) {
      const otp = await this.otp.issue({ purpose: 'LOGIN', email: user.email, userId: user.id });
      return { otpRequired: true, ...otp };
    }

    if (!user.emailVerifiedAt) {
      await this.otp.issue({ purpose: 'EMAIL_VERIFY', email: user.email, userId: user.id }).catch(() => undefined);
      throw new ForbiddenException({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Please verify your email first. We sent a new 6-digit code to your inbox.',
      });
    }
    return this.startSession(user, ctx);
  }

  async loginVerifyOtp(email: string, code: string, ctx: Ctx) {
    const { userId } = await this.otp.verify({ purpose: 'LOGIN', email, code });
    const user = await this.prisma.user.findFirst({ where: { id: userId ?? undefined, email } });
    if (!user || !isStaff(user.role)) throw new UnauthorizedException(BAD_LOGIN);
    return this.startSession(user, ctx);
  }

  private async startSession(user: User, ctx: Ctx) {
    const days = await this.settings.get('security.sessionDays');
    const secret = this.crypto.token(48);
    const session = await this.prisma.session.create({
      data: {
        userId: user.id, refreshHash: this.crypto.sha256(secret), device: ctx.device.slice(0, 200),
        ipAddress: ctx.ip, expiresAt: new Date(Date.now() + days * 86_400_000),
      },
    });
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await this.audit.log({ actorId: user.id, actorRole: user.role, action: 'AUTH_LOGIN', recordType: 'Session', recordId: session.id, ipAddress: ctx.ip });
    return this.tokens(user.id, session.id, `${session.id}.${secret}`, user);
  }

  private async tokens(userId: string, sessionId: string, refreshToken: string, user: Pick<User, 'role' | 'status' | 'mustChangePassword'>) {
    const accessToken = await this.jwt.signAsync({ sub: userId, sid: sessionId }, { secret: env.jwtAccessSecret, expiresIn: ACCESS_TTL_SECONDS });
    return {
      accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS,
      role: user.role, status: user.status, mustChangePassword: user.mustChangePassword,
    };
  }

  async refresh(refreshToken: string) {
    const [sid, secret] = refreshToken.split('.');
    const session = sid && secret
      ? await this.prisma.session.findUnique({ where: { id: sid }, include: { user: true } })
      : null;
    if (!session || session.revokedAt || session.expiresAt < new Date() || !this.crypto.safeEqual(session.refreshHash, this.crypto.sha256(secret!))) {
      throw new UnauthorizedException({ code: 'SESSION_ENDED', message: 'Your session has ended. Please log in again.' });
    }
    if (session.user.status === 'CLOSED') throw new UnauthorizedException({ code: 'ACCOUNT_CLOSED', message: 'This account is closed.' });
    const next = this.crypto.token(48);
    await this.prisma.session.update({ where: { id: session.id }, data: { refreshHash: this.crypto.sha256(next), lastActiveAt: new Date() } });
    return this.tokens(session.userId, session.id, `${session.id}.${next}`, session.user);
  }

  // ───────────── Sessions ─────────────

  async logout(sessionId: string, userId: string) {
    await this.prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    return { message: 'Logged out.' };
  }

  async listSessions(userId: string, currentId: string) {
    const rows = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastActiveAt: 'desc' },
    });
    return rows.map((s) => ({
      id: s.id, device: s.device, ipAddress: s.ipAddress, location: s.location,
      startedAt: s.startedAt, lastActiveAt: s.lastActiveAt, current: s.id === currentId,
    }));
  }

  async revokeSession(userId: string, sessionId: string) {
    const res = await this.prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (res.count === 0) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found.' });
    return { message: 'Device logged out.' };
  }

  async logoutAll(userId: string, exceptSessionId?: string) {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      data: { revokedAt: new Date() },
    });
    return { message: 'All other devices have been logged out.' };
  }

  // ───────────── Passwords ─────────────

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && user.status !== 'CLOSED') {
      await this.otp.issue({ purpose: 'PASSWORD_RESET', email, userId: user.id }).catch((e) => {
        // A resend-wait error would reveal that the account exists, so it is swallowed here.
        if (!(e instanceof HttpException) || e.getStatus() !== HttpStatus.TOO_MANY_REQUESTS) throw e;
      });
    }
    return { message: 'If this email is registered, we have sent a 6-digit code to it.' };
  }

  async resetPassword(dto: ResetPasswordDto, ctx: Ctx) {
    this.checkPasswords(dto.newPassword, dto.confirmPassword, dto.email);
    // A staff account that uses an authenticator app needs it here too, so an email break-in alone cannot take the account.
    const target = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (target && isStaff(target.role) && target.totpEnabledAt) {
      if (!dto.totp) return { totpRequired: true };
      if (!(await this.totp.verifyLogin(target, dto.totp))) throw new BadRequestException({ code: 'TOTP_INVALID', field: 'totp', message: 'The authenticator code is not correct.' });
    }
    // Refused before the email code is used up, so the person can simply type a different password.
    if (target && (await verifyPassword(target.passwordHash, dto.newPassword))) {
      throw new BadRequestException({ code: 'VALIDATION', field: 'newPassword', message: 'Please choose a password you have not used on this account before.' });
    }
    const { userId } = await this.otp.verify({ purpose: 'PASSWORD_RESET', email: dto.email, code: dto.code });
    const user = await this.prisma.user.findFirst({ where: { id: userId ?? undefined, email: dto.email } });
    if (!user) throw new BadRequestException({ code: 'OTP_INVALID', message: 'That code is wrong or has expired. Please ask for a new code.' });
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(dto.newPassword), mustChangePassword: false, failedLogins: 0, lockedUntil: null },
      }),
      this.prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.log({ actorId: user.id, actorRole: user.role, action: 'AUTH_PASSWORD_RESET', recordType: 'User', recordId: user.id, ipAddress: ctx.ip });
    await this.notifySecurity(user.id, 'Your password was changed', 'Your password was changed. If this was not you, contact support right away.');
    return { message: 'Password updated. Please log in with your new password.' };
  }

  async changePassword(userId: string, sessionId: string, dto: ChangePasswordDto, ctx: Ctx) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await verifyPassword(user.passwordHash, dto.currentPassword))) {
      throw new BadRequestException({ code: 'WRONG_PASSWORD', field: 'currentPassword', message: 'Your current password is not correct.' });
    }
    this.checkPasswords(dto.newPassword, dto.confirmPassword, user.email);
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException({ code: 'VALIDATION', field: 'newPassword', message: 'The new password must be different from the current one.' });
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(dto.newPassword), mustChangePassword: false } });
    // Changing the password logs out all other devices.
    await this.prisma.session.updateMany({ where: { userId, revokedAt: null, id: { not: sessionId } }, data: { revokedAt: new Date() } });
    await this.audit.log({ actorId: userId, actorRole: user.role, action: 'AUTH_PASSWORD_CHANGED', recordType: 'User', recordId: userId, ipAddress: ctx.ip });
    await this.notifySecurity(userId, 'Your password was changed', 'Your password was changed and your other devices were logged out. If this was not you, contact support right away.');
    return { message: 'Password changed. Your other devices have been logged out.' };
  }

  // Tell an agent about a sign-up or application that used their code. A failure here must never block the sign-up.
  private async tellAgent(agentId: string, title: string, message: string, link: string) {
    try {
      const a = await this.prisma.agent.findUnique({ where: { id: agentId }, select: { userId: true } });
      if (a) await this.notifications.notify({ userId: a.userId, type: 'SYSTEM', title, message, link, push: true });
    } catch { /* ignore */ }
  }

  // Every Super Admin is told about a new investor with their name, email and phone. A failure here must never block the sign-up.
  private async tellAdmins(title: string, message: string, link: string) {
    try {
      const admins = await this.prisma.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { id: true } });
      for (const a of admins) await this.notifications.notify({ userId: a.id, type: 'SYSTEM', title, message, link, push: true, email: true });
    } catch { /* ignore */ }
  }

  private notifySecurity(userId: string, title: string, message: string) {
    return this.notifications.notify({ userId, type: 'SECURITY', title, message, push: true });
  }

  // ───────────── Profile ─────────────

  async me(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { investor: { include: { agent: { select: { fullName: true } } } }, agent: true },
    });
    return {
      id: u.id, email: u.email, phone: u.phone, role: u.role as Role, status: u.status,
      emailVerified: !!u.emailVerifiedAt, mustChangePassword: u.mustChangePassword,
      investor: u.investor && {
        fullName: u.investor.fullName, country: u.investor.country, address: u.investor.address,
        kycStatus: u.investor.kycStatus, linkedAgent: u.investor.agent?.fullName ?? null,
      },
      agent: u.agent && { fullName: u.agent.fullName, status: u.agent.status, referralCode: u.agent.referralCode },
    };
  }
}

/** 503 with a plain message when a required document has not been published yet. */
class ServiceNotReady extends HttpException {
  constructor(message: string) {
    super({ code: 'LEGAL_NOT_PUBLISHED', message }, HttpStatus.SERVICE_UNAVAILABLE);
  }
}
