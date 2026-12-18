import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { env } from './config/env';

/** Shared by main.ts and the tests so both run the same rules. */
export function configureApp(app: NestExpressApplication) {
  app.set('trust proxy', 1);
  app.use(helmet());
  app.enableCors({ origin: env.webOrigins, credentials: true });
  app.setGlobalPrefix('api');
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
