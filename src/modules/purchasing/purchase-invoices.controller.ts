import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { CreateBillDto } from './dto/purchasing.dto';
import { PurchaseInvoicesService } from './purchase-invoices.service';

@ApiTags('purchase-invoices')
@ApiBearerAuth()
@Controller({ path: 'purchase-invoices', version: '1' })
export class PurchaseInvoicesController {
  constructor(private readonly bills: PurchaseInvoicesService) {}

  @Get()
  list(
    @Query() q: PaginationQuery,
    @Query('status') status?: string,
    @Query('supplier_id') supplier_id?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('unpaid') unpaid?: string,
  ) {
    return this.bills.list(q, { status, supplier_id, from, to, unpaid });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.bills.get(id);
  }

  @Post()
  @RequirePermissions('purchasing:write')
  create(@Body() dto: CreateBillDto, @CurrentUser() user: { id: string }) {
    return this.bills.create(dto, user.id);
  }

  @Post(':id/post')
  @RequirePermissions('purchasing:post')
  post(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.bills.post(id, user.id);
  }

  @Post(':id/void')
  @RequirePermissions('purchasing:post')
  void(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.bills.void(id, user.id);
  }
}
