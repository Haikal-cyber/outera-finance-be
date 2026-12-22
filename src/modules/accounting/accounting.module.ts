import { Module } from '@nestjs/common';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { JournalController } from './journal.controller';
import { PeriodsController } from './periods.controller';
import { NumberingService } from './numbering.service';
import { PostingService } from './posting.service';
import { ProvisioningService } from './provisioning.service';

@Module({
  controllers: [AccountsController, JournalController, PeriodsController],
  providers: [AccountsService, NumberingService, PostingService, ProvisioningService],
  exports: [AccountsService, NumberingService, PostingService, ProvisioningService],
})
export class AccountingModule {}
