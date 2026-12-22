import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { CashBankService } from './cash-bank.service';
import { CreateCashAccountDto, CreateCashTransactionDto, CreateTransferDto } from './dto/cashbank.dto';

@ApiTags('cash-bank')
@ApiBearerAuth()
@Controller({ path: 'cash-bank', version: '1' })
export class CashBankController {
  constructor(private readonly svc: CashBankService) {}

  @Get('accounts')
  accounts() {
    return this.svc.listAccounts();
  }

  @Get('summary')
  summary() {
    return this.svc.summary();
  }

  @Post('accounts')
  @RequirePermissions('cashbank:write')
  createAccount(@Body() dto: CreateCashAccountDto) {
    return this.svc.createAccount(dto);
  }

  @Patch('accounts/:id')
  @RequirePermissions('cashbank:write')
  updateAccount(@Param('id') id: string, @Body() dto: { is_active?: boolean; bank_name?: string; account_no?: string }) {
    return this.svc.updateAccount(id, dto);
  }

  @Delete('accounts/:id')
  @RequirePermissions('cashbank:write')
  removeAccount(@Param('id') id: string) {
    return this.svc.removeAccount(id);
  }

  @Get('transactions')
  transactions(
    @Query() q: PaginationQuery,
    @Query('cash_account_id') cash_account_id?: string,
    @Query('direction') direction?: string,
    @Query('recon') recon?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.svc.listTransactions(q, { cash_account_id, direction, recon, from, to });
  }

  @Post('transactions')
  @RequirePermissions('cashbank:write')
  createTransaction(@Body() dto: CreateCashTransactionDto, @CurrentUser() user: { id: string }) {
    return this.svc.createTransaction(dto, user.id);
  }

  @Post('transfers')
  @RequirePermissions('cashbank:write')
  transfer(@Body() dto: CreateTransferDto, @CurrentUser() user: { id: string }) {
    return this.svc.createTransfer(dto, user.id);
  }

  @Get('transfers')
  transfers(@Query() q: PaginationQuery) {
    return this.svc.listTransfers(q);
  }
}
