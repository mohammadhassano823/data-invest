import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role, UserStatus } from '../../generated/prisma/enums';

export interface AuthUser {
  id: string;
  role: Role;
  status: UserStatus;
  sessionId: string;
  mustChangePassword: boolean;
  emailVerified: boolean;
}

export const IS_PUBLIC = 'isPublic';
export const ROLES_KEY = 'roles';
export const REQUIRE_ACTIVE = 'requireActive';
export const ALLOW_PASSWORD_CHANGE = 'allowPasswordChange';

/** No login needed. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Only these roles may call the route. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
/** Suspended users can view records but cannot create a request (section 3). */
export const RequireActive = () => SetMetadata(REQUIRE_ACTIVE, true);
/** Route that stays usable while a forced password change is pending. */
export const AllowPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE, true);

export const CurrentUser = createParamDecorator((_d: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user as AuthUser;
});

export const ClientIp = createParamDecorator((_d: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest();
  return (req.ip as string) ?? '';
});

export const UserAgent = createParamDecorator((_d: unknown, ctx: ExecutionContext): string => {
  return (ctx.switchToHttp().getRequest().headers['user-agent'] as string) ?? 'Unknown device';
});
