import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { map, Observable } from 'rxjs';
import { env } from '../../config/env';

export const AT_COOKIE = 'di_at';
export const RT_COOKIE = 'di_rt';
export const FLAG_COOKIE = 'di_s'; // not secret: only tells the website "someone is signed in"

export function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

/**
 * The website never sees a token. After a login or refresh the tokens are moved out of the reply into
 * httpOnly cookies, so a script injected into a page cannot steal them. The mobile app does not send
 * X-Client: web, so it keeps getting tokens in the reply.
 */
@Injectable()
export class WebSessionInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = ctx.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    if (req.headers['x-client'] !== 'web') return next.handle();
    const secure = env.appEnv === 'production';
    const base = { httpOnly: true, secure, sameSite: 'strict' as const, path: '/api' };
    return next.handle().pipe(map((body: unknown) => {
      const b = body as Record<string, unknown> | null;
      if (b && typeof b === 'object' && typeof b.accessToken === 'string' && typeof b.refreshToken === 'string') {
        res.cookie(AT_COOKIE, b.accessToken, { ...base, maxAge: 15 * 60_000 });
        res.cookie(RT_COOKIE, b.refreshToken, { ...base, path: '/api/auth', maxAge: 30 * 86_400_000 });
        res.cookie(FLAG_COOKIE, '1', { httpOnly: false, secure, sameSite: 'strict', path: '/', maxAge: 30 * 86_400_000 });
        const { accessToken: _a, refreshToken: _r, ...rest } = b; void _a; void _r;
        return { ...rest, authenticated: true };
      }
      if (/\/auth\/logout(-all)?$/.test(req.path)) {
        res.clearCookie(AT_COOKIE, base); res.clearCookie(RT_COOKIE, { ...base, path: '/api/auth' }); res.clearCookie(FLAG_COOKIE, { path: '/' });
      }
      return body;
    }));
  }
}
