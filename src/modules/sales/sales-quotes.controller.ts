import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { SalesQuotesService } from './sales-quotes.service';

@ApiTags('sales-quotes')
@ApiBearerAuth()
@Controller({ path: 'sales-quotes', version: '1' })
export class SalesQuotesController {
  constructor(private readonly quotes: SalesQuotesService) {}

  @Get()
  list(
    @Query() q: PaginationQuery,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('open') open?: string,
  ) {
    return this.quotes.list(q, { status, from, to, open });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.quotes.get(id);
  }

  @Post()
  @RequirePermissions('sales:write')
  create(@Body() dto: any, @CurrentUser() user: { id: string }) {
    return this.quotes.create(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions('sales:write')
  update(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: { id: string }) {
    return this.quotes.update(id, dto, user.id);
  }

  @Post(':id/send')
  @RequirePermissions('sales:write')
  send(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.quotes.send(id, user.id);
  }

  @Post(':id/accept')
  @RequirePermissions('sales:write')
  accept(@Param('id') id: string) {
    return this.quotes.accept(id);
  }

  @Post(':id/reject')
  @RequirePermissions('sales:write')
  reject(@Param('id') id: string) {
    return this.quotes.reject(id);
  }

  @Post(':id/duplicate')
  @RequirePermissions('sales:write')
  duplicate(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.quotes.duplicate(id, user.id);
  }

  @Post(':id/convert')
  @RequirePermissions('sales:write')
  convert(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.quotes.convert(id, user.id);
  }

  @Delete(':id')
  @RequirePermissions('sales:write')
  remove(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.quotes.remove(id, user.id);
  }
}
