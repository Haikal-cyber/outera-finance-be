import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Resolves X-Company header → membership → sets tenantId/companyId/permissions in CLS.
 * Runs after JwtAuthGuard; skips public routes and requests without the header.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly cls: ClsService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const user = this.cls.get('user');
    if (!user) return true; // public route or unauthenticated — JwtAuthGuard decides

    const companyId = req.headers['x-company'];
    if (!companyId || typeof companyId !== 'string') return true;

    const membership = await this.prisma.company_membership.findFirst({
      where: { company_id: companyId, user_id: user.id, deleted_at: null },
      include: { role: { include: { permissions: { include: { permission: true } } } }, company: true },
    });
    if (!membership) {
      throw new ForbiddenException({
        code: 'NO_COMPANY_ACCESS',
        message: 'User tidak memiliki akses ke company ini',
      });
    }

    this.cls.set('companyId', membership.company_id);
    this.cls.set('tenantId', membership.tenant_id);
    this.cls.set('membershipId', membership.id);
    this.cls.set(
      'permissions',
      membership.role.is_system && membership.role.name === 'owner'
        ? ['*']
        : membership.role.permissions.map((rp) => rp.permission.code),
    );
    return true;
  }
}
