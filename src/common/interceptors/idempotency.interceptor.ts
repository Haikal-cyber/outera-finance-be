import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { Observable, of, tap } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Idempotency-Key replay per API_ARCHITECTURE: on POST, if the key was already
 * processed for this tenant, return the stored response instead of re-executing.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly cls: ClsService,
    private readonly prisma: PrismaService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const key = req.headers['idempotency-key'];
    if (req.method !== 'POST' || typeof key !== 'string' || !key) {
      return next.handle();
    }

    const tenantId = this.cls.get('tenantId') ?? 'public';
    const existing = await this.prisma.idempotency_key.findUnique({
      where: { tenant_id_key: { tenant_id: tenantId, key } },
    });
    if (existing?.response) {
      res.status(existing.status_code ?? 200);
      return of(existing.response);
    }

    return next.handle().pipe(
      tap((body) => {
        void this.prisma.idempotency_key
          .create({
            data: {
              tenant_id: tenantId,
              company_id: this.cls.get('companyId') ?? null,
              key,
              method: req.method,
              path: req.originalUrl,
              status_code: res.statusCode,
              response: body as object,
            },
          })
          .catch(() => undefined); // best-effort; unique race = already stored
      }),
    );
  }
}
