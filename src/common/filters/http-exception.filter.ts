import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'crypto';

/** Error shape per API_ARCHITECTURE: { code, message, details, trace_id }. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const traceId = randomUUID();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Terjadi kesalahan internal';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'object' && body !== null) {
        const b = body as Record<string, unknown>;
        code = (b.code as string) ?? exception.name;
        message = Array.isArray(b.message) ? b.message.join('; ') : ((b.message as string) ?? exception.message);
        details = b.details ?? (Array.isArray(b.message) ? b.message : undefined);
      } else {
        message = String(body);
        code = exception.name;
      }
    } else {
      this.logger.error(exception);
    }

    res.status(status).json({ code, message, details, trace_id: traceId });
  }
}
