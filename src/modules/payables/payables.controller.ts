import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { CreateSupplierPaymentDto } from './dto/payables.dto';
import { SupplierPaymentsService } from './supplier-payments.service';

@ApiTags('supplier-payments')
@ApiBearerAuth()
@Controller({ path: 'supplier-payments', version: '1' })
export class SupplierPaymentsController {
  constructor(private readonly payments: SupplierPaymentsService) {}

  @Get()
  list(
    @Query() q: PaginationQuery,
    @Query('supplier_id') supplier_id?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('method') method?: string,
    @Query('status') status?: string,
  ) {
    return this.payments.list(q, { supplier_id, from, to, method, status });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.payments.get(id);
  }

  @Post()
  @RequirePermissions('purchasing:post')
  create(@Body() dto: CreateSupplierPaymentDto, @CurrentUser() user: { id: string }) {
    return this.payments.create(dto, user.id);
  }

  @Post(':id/void')
  @RequirePermissions('purchasing:post')
  void(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.payments.void(id, user.id);
  }
}

@ApiTags('payables')
@ApiBearerAuth()
@Controller({ path: 'payables', version: '1' })
export class PayablesController {
  constructor(private readonly payments: SupplierPaymentsService) {}

  /** Open bills for a supplier — allocation table in the payment form. */
  @Get()
  open(@Query('supplier_id') supplierId: string) {
    return this.payments.openPayables(supplierId);
  }
}
