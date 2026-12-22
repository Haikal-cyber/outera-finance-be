import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClsService } from 'nestjs-cls';
import { PERMISSIONS_KEY } from './decorators';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly cls: ClsService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;

    const granted: string[] = this.cls.get('permissions') ?? [];
    if (granted.includes('*')) return true;
    if (!required.every((p) => granted.includes(p))) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: `Izin tidak mencukupi: butuh ${required.join(', ')}`,
      });
    }
    return true;
  }
}
