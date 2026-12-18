import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';

/** Clean, consistent errors. Unexpected errors give a short apology and a support reference (section 11). */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const obj = typeof body === 'string' ? { message: body } : (body as Record<string, unknown>);
      const message = Array.isArray(obj.message) ? obj.message : obj.message;
      res.status(status).json({
        statusCode: status,
        code: obj.code ?? HttpStatus[status] ?? 'ERROR',
        ...obj,
        message,
      });
      return;
    }
    const reference = `ERR-${randomBytes(4).toString('hex').toUpperCase()}`;
    // Only the type and reference are logged: never request bodies (they may hold passwords or OTPs).
    this.log.error(`${reference} ${(exception as Error)?.name}: ${(exception as Error)?.message}`);
    res.status(500).json({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: `Sorry, something went wrong on our side. Please try again, and quote reference ${reference} if you contact support.`,
      reference,
    });
  }
}
