import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import { ClsServiceManager } from 'nestjs-cls';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const PERMISSIONS_KEY = 'permissions';
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/** True for routes that need an authenticated user but not a company context (auth/me, onboarding). */
export const NO_COMPANY_KEY = 'noCompany';
export const NoCompany = () => SetMetadata(NO_COMPANY_KEY, true);

export const CurrentUser = createParamDecorator((_data: unknown, _ctx: ExecutionContext) => {
  const cls = ClsServiceManager.getClsService();
  return cls.get('user');
});
