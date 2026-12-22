import {
  Body, Controller, Get, Param, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { CreatePaymentDto } from './dto/receivables.dto';
import { CustomerPaymentsService } from './customer-payments.service';
import { StatementsService } from './statements.service';

@ApiTags('customer-payments')
@ApiBearerAuth()
@Controller({ path: 'customer-payments', version: '1' })
export class CustomerPaymentsController {
  constructor(private readonly payments: CustomerPaymentsService) {}

  @Get()
  list(
    @Query() q: PaginationQuery,
    @Query('customer_id') customer_id?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('method') method?: string,
    @Query('status') status?: string,
  ) {
    return this.payments.list(q, { customer_id, from, to, method, status });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.payments.get(id);
  }

  @Post()
  @RequirePermissions('sales:post')
  create(@Body() dto: CreatePaymentDto, @CurrentUser() user: { id: string }) {
    return this.payments.create(dto, user.id);
  }

  @Post(':id/void')
  @RequirePermissions('sales:post')
  void(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.payments.void(id, user.id);
  }
}

@ApiTags('receivables')
@ApiBearerAuth()
@Controller({ path: 'receivables', version: '1' })
export class ReceivablesController {
  constructor(private readonly payments: CustomerPaymentsService) {}

  /** Open invoices for a customer — allocation table in the payment form. */
  @Get()
  open(@Query('customer_id') customerId: string) {
    return this.payments.openReceivables(customerId);
  }
}

@ApiTags('customers')
@ApiBearerAuth()
@Controller({ path: 'customers', version: '1' })
export class CustomersController {
  constructor(private readonly statements: StatementsService) {}

  /** Kartu Piutang — running balance statement + aging strip. */
  @Get(':id/statement')
  statement(@Param('id') id: string, @Query('from') from?: string, @Query('to') to?: string) {
    return this.statements.statement(id, from, to);
  }
}
