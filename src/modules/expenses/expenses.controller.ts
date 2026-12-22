import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { CreateExpenseDto } from './dto/expenses.dto';
import { ExpensesService } from './expenses.service';

@ApiTags('expenses')
@ApiBearerAuth()
@Controller({ path: 'expenses', version: '1' })
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  list(
    @Query() q: PaginationQuery,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('cash_account_id') cashAccountId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.expenses.list(q, { status, category, cash_account_id: cashAccountId, from, to });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.expenses.get(id);
  }

  @Post()
  @RequirePermissions('expenses:write')
  create(@Body() dto: CreateExpenseDto, @CurrentUser() user: { id: string }) {
    return this.expenses.create(dto, user.id);
  }

  @Post(':id/post')
  @RequirePermissions('expenses:write')
  post(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.expenses.post(id, user.id);
  }

  @Post(':id/void')
  @RequirePermissions('expenses:write')
  void(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.expenses.void(id, user.id);
  }
}
