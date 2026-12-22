import {
  Body, Controller, Get, Param, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { CreateInvoiceDto } from './dto/sales.dto';
import { SalesInvoicesService } from './sales-invoices.service';

@ApiTags('sales-invoices')
@ApiBearerAuth()
@Controller({ path: 'sales-invoices', version: '1' })
export class SalesInvoicesController {
  constructor(private readonly invoices: SalesInvoicesService) {}

  @Get()
  list(
    @Query() q: PaginationQuery,
    @Query('status') status?: string,
    @Query('customer_id') customer_id?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('unpaid') unpaid?: string,
    @Query('overdue') overdue?: string,
  ) {
    return this.invoices.list(q, { status, customer_id, from, to, unpaid, overdue });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.invoices.get(id);
  }

  @Post()
  @RequirePermissions('sales:write')
  create(@Body() dto: CreateInvoiceDto, @CurrentUser() user: { id: string }) {
    return this.invoices.create(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions('sales:write')
  update(@Param('id') id: string, @Body() dto: CreateInvoiceDto, @CurrentUser() user: { id: string }) {
    return this.invoices.update(id, dto, user.id);
  }

  @Post(':id/post')
  @RequirePermissions('sales:post')
  post(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.invoices.post(id, user.id);
  }

  @Post(':id/void')
  @RequirePermissions('sales:post')
  void(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.invoices.void(id, user.id);
  }

  @Post(':id/send')
  @RequirePermissions('sales:write')
  send(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.invoices.send(id, user.id);
  }
}
