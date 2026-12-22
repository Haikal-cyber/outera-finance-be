import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { CompaniesController } from './companies.controller';
import { OnboardingController } from './onboarding.controller';

@Module({
  imports: [AccountingModule],
  controllers: [OnboardingController, CompaniesController],
})
export class TenancyModule {}
