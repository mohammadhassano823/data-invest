import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { env } from './config/env';
import { WebSessionInterceptor } from './common/interceptors/web-session.interceptor';

/** Shared by main.ts and the tests so both run the same rules. */
export function configureApp(app: NestExpressApplication) {
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' }, referrerPolicy: { policy: 'no-referrer' } }));
  // Nothing from the API (balances, IDs, bank details) may be kept in a browser or proxy cache.
  app.use((_req: unknown, res: { setHeader: (k: string, v: string) => void }, next: () => void) => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Pragma', 'no-cache'); res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()'); next(); });
  app.enableCors({ origin: env.webOrigins, credentials: true, allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Client', 'X-Requested-With'] });
  app.setGlobalPrefix('api');
  app.useGlobalInterceptors(new WebSessionInterceptor());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => {
        const first = errors[0];
        const message = first ? (Object.values(first.constraints ?? {})[0] ?? 'Invalid value.') : 'Invalid request.';
        return new BadRequestException({
          code: 'VALIDATION',
          field: first?.property,
          message,
          errors: errors.map((e) => ({ field: e.property, message: Object.values(e.constraints ?? {})[0] })),
        });
      },
    }),
  );
}
