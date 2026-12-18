import {
  CallHandler, ConflictException, ExecutionContext, Injectable, NestInterceptor,
  SetMetadata, UnprocessableEntityException, UseInterceptors, applyDecorators, BadRequestException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Observable, from, of } from 'rxjs';
import { catchError, mergeMap } from 'rxjs/operators';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Rule 6: pressing a button twice (or retrying after a dropped connection) creates only one transaction.
 * The client sends an Idempotency-Key header; a repeat with the same key returns the first result.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = ctx.switchToHttp().getRequest();
    const res = ctx.switchToHttp().getResponse();
    const raw = req.headers['idempotency-key'];
    const headerKey = Array.isArray(raw) ? raw[0] : raw;
    if (!headerKey || headerKey.length < 8 || headerKey.length > 128) {
      throw new BadRequestException({ code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'This request needs an Idempotency-Key header (8 to 128 characters).' });
    }
    const key = `${req.user?.id ?? 'anon'}:${headerKey}`;
    const requestHash = createHash('sha256').update(`${req.method} ${req.originalUrl} ${JSON.stringify(req.body ?? {})}`).digest('hex');

    try {
      await this.prisma.idempotencyKey.create({ data: { key, userId: req.user?.id, requestHash } });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
      const existing = await this.prisma.idempotencyKey.findUnique({ where: { key } });
      if (!existing) throw e;
      if (existing.requestHash !== requestHash) {
        throw new UnprocessableEntityException({ code: 'IDEMPOTENCY_KEY_REUSED', message: 'This key was already used for a different request.' });
      }
      if (existing.responseCode === null) {
        throw new ConflictException({ code: 'REQUEST_IN_PROGRESS', message: 'This request is already being processed.' });
      }
      res.status(existing.responseCode);
      return of(existing.responseBody);
    }

    return next.handle().pipe(
      mergeMap((body) =>
        from(
          this.prisma.idempotencyKey
            .update({
              where: { key },
              data: { responseCode: res.statusCode, responseBody: (body ?? Prisma.JsonNull) as Prisma.InputJsonValue },
            })
            .then(() => body),
        ),
      ),
      catchError((err) =>
        // A failed attempt may be retried with the same key.
        from(this.prisma.idempotencyKey.delete({ where: { key } }).catch(() => undefined)).pipe(
          mergeMap(() => {
            throw err;
          }),
        ),
      ),
    );
  }
}

export const IDEMPOTENT = 'idempotent';
export const Idempotent = () => applyDecorators(SetMetadata(IDEMPOTENT, true), UseInterceptors(IdempotencyInterceptor));
