import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { SalesOrdersService } from './sales-orders.service';

@ApiTags('sales-orders')
@ApiBearerAuth()
@Controller({ path: 'sales-orders', version: '1' })
export class SalesOrdersController {
  constructor(private readonly orders: SalesOrdersService) {}

  @Get()
  list(
    @Query() q: PaginationQuery,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.orders.list(q, { status, from, to });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.orders.get(id);
  }

  @Post()
  @RequirePermissions('sales:write')
  create(@Body() dto: any, @CurrentUser() user: { id: string }) {
    return this.orders.create(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions('sales:write')
  update(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: { id: string }) {
    return this.orders.update(id, dto, user.id);
  }

  @Post(':id/confirm')
  @RequirePermissions('sales:write')
  confirm(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.orders.confirm(id, user.id);
  }

  @Post(':id/send')
  @RequirePermissions('sales:write')
  send(@Param('id') id: string) {
    return this.orders.send(id);
  }

  @Post(':id/cancel')
  @RequirePermissions('sales:write')
  cancel(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.orders.cancel(id, user.id);
  }

  @Post(':id/deliveries')
  @RequirePermissions('sales:write')
  deliver(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: { id: string }) {
    return this.orders.deliver(id, dto, user.id);
  }

  @Post(':id/invoice')
  @RequirePermissions('sales:write')
  createInvoice(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.orders.createInvoice(id, user.id);
  }

  @Delete(':id')
  @RequirePermissions('sales:write')
  remove(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.orders.remove(id, user.id);
  }
}
