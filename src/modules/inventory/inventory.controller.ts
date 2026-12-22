import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { CurrentUser } from '../../common/auth/decorators';
import { CreateStockOpnameDto } from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@ApiTags('inventory')
@ApiBearerAuth()
@Controller({ path: 'inventory', version: '1' })
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get('movements')
  listMovements(
    @Query() q: PaginationQuery,
    @Query('product_id') productId?: string,
    @Query('type') type?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.listMovements(q, { product_id: productId, type, from, to });
  }

  @Post('stock-opname')
  createOpname(@Body() dto: CreateStockOpnameDto, @CurrentUser() user: { id: string }) {
    return this.service.createOpname(dto, user.id);
  }
}
