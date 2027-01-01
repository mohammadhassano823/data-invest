import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { env } from '../../config/env';
import { AT_COOKIE, readCookie } from '../interceptors/web-session.interceptor';
import { SettingsService } from '../services/settings.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  ALLOW_PASSWORD_CHANGE, AuthUser, IS_PUBLIC, REQUIRE_ACTIVE, ROLES_KEY,
} from '../decorators';
import type { Role } from '../../generated/prisma/enums';

/** One global guard: login check, role check, suspended check, forced password change. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  private ips: { at: number; list: string[] } = { at: 0, list: [] };
  private async allowedIps() {
    if (Date.now() - this.ips.at > 3_000) this.ips = { at: Date.now(), list: await this.settings.get('security.adminIps') };
    return this.ips.list;
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    // The website keeps its token in an httpOnly cookie. Such calls must also prove they come from our own pages.
    const cookieToken = bearer ? undefined : readCookie(req, AT_COOKIE);
    const token = bearer ?? cookieToken;
    if (cookieToken && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers['x-requested-with'] !== 'datainvest') {
      throw new ForbiddenException({ code: 'CSRF', message: 'This request did not come from the DataNexaPro website.' });
    }
    if (!token) throw new UnauthorizedException({ code: 'NOT_LOGGED_IN', message: 'Please log in to continue.' });

    let payload: { sub: string; sid: string };
    try {
      payload = await this.jwt.verifyAsync(token, { secret: env.jwtAccessSecret, algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException({ code: 'TOKEN_EXPIRED', message: 'Your session has ended. Please log in again.' });
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: { user: true },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date() || session.userId !== payload.sub) {
      throw new UnauthorizedException({ code: 'SESSION_ENDED', message: 'Your session has ended. Please log in again.' });
    }
    const u = session.user;
    if (u.status === 'CLOSED') throw new UnauthorizedException({ code: 'ACCOUNT_CLOSED', message: 'This account is closed.' });

    const user: AuthUser = {
      id: u.id, role: u.role, status: u.status, sessionId: session.id,
      mustChangePassword: u.mustChangePassword, emailVerified: !!u.emailVerifiedAt,
    };
    req.user = user;

    const staff = u.role === 'SUPER_ADMIN' || u.role === 'AUDITOR';
    if (staff) {
      const allowed = await this.allowedIps();
      if (allowed.length > 0 && !allowed.includes(req.ip as string)) {
        throw new ForbiddenException({ code: 'IP_NOT_ALLOWED', message: 'Staff accounts can only be used from the office network.' });
      }
    }
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    // The auditor can look at everything the admin can, but cannot change anything.
    const auditorReading = user.role === 'AUDITOR' && !!roles?.includes('SUPER_ADMIN') && req.method === 'GET';
    if (roles && !roles.includes(user.role) && !auditorReading) {
      // Never reveal that another role's area exists.
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'You do not have access to this.' });
    }

    if (user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE, targets)) {
      throw new ForbiddenException({ code: 'PASSWORD_CHANGE_REQUIRED', message: 'You must change your password before you continue.' });
    }

    if (this.reflector.getAllAndOverride<boolean>(REQUIRE_ACTIVE, targets) && user.status === 'SUSPENDED') {
      throw new ForbiddenException({
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account is suspended. You can view your records but cannot make new requests. Please contact support.',
      });
    }

    // Light "last active" update, at most once a minute.
    if (Date.now() - session.lastActiveAt.getTime() > 60_000) {
      void this.prisma.session.update({ where: { id: session.id }, data: { lastActiveAt: new Date() } }).catch(() => undefined);
    }
    return true;
  }
}
