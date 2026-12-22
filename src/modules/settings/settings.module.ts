import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { SettingsController } from './settings.controller';

@Module({
  imports: [AccountingModule],
  controllers: [SettingsController],
})
export class SettingsModule {}
