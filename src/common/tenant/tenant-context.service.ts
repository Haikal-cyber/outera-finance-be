import { Injectable, BadRequestException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}

/** Per-request tenant scope, populated by TenantGuard from X-Company + membership. */
@Injectable()
export class TenantContext {
  constructor(private readonly cls: ClsService) {}

  get user(): AuthUser | null {
    return this.cls.get('user') ?? null;
  }

  get userId(): string | null {
    return this.user?.id ?? null;
  }

  get tenantId(): string | null {
    return this.cls.get('tenantId') ?? null;
  }

  get companyId(): string | null {
    return this.cls.get('companyId') ?? null;
  }

  get permissions(): string[] {
    return this.cls.get('permissions') ?? [];
  }

  /** Throws unless a company scope was resolved (X-Company header + membership). */
  requireCompanyId(): string {
    const id = this.companyId;
    if (!id) {
      throw new BadRequestException({
        code: 'COMPANY_SCOPE_REQUIRED',
        message: 'Header X-Company wajib diisi dengan id company yang valid',
      });
    }
    return id;
  }
}
