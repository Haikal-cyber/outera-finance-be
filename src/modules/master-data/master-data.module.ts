import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { ContactsController } from './contacts.controller';
import { ProductsController } from './products.controller';

@Module({
  imports: [AccountingModule],
  controllers: [ContactsController, ProductsController],
})
export class MasterDataModule {}
