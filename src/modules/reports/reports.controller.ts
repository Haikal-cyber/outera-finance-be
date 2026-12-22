import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@Controller({ path: 'reports', version: '1' })
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('trial-balance')
  trialBalance(@Query('year') year?: string, @Query('month') month?: string) {
    return this.reports.trialBalance(year ? Number(year) : new Date().getUTCFullYear(), month ? Number(month) : undefined);
  }

  @Get('general-ledger')
  generalLedger(
    @Query('account_id') accountId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    if (!accountId) {
      throw new BadRequestException({ code: 'ACCOUNT_REQUIRED', message: 'Parameter account_id wajib' });
    }
    return this.reports.generalLedger({ account_id: accountId, from, to, cursor, limit: limit ? Number(limit) : undefined });
  }

  @Get('balance-sheet')
  balanceSheet(@Query('as_of') asOf?: string) {
    return this.reports.balanceSheet(asOf);
  }

  @Get('income-statement')
  incomeStatement(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.incomeStatement(from, to);
  }

  @Get('ar-aging')
  arAging(@Query('as_of') asOf?: string) {
    return this.reports.arAging(asOf);
  }

  @Get('ap-aging')
  apAging(@Query('as_of') asOf?: string) {
    return this.reports.apAging(asOf);
  }

  @Get('cash-flow')
  cashFlow(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.cashFlow(from, to);
  }

  @Get('tax-summary')
  taxSummary(@Query('year') year?: string, @Query('month') month?: string) {
    return this.reports.taxSummary(year ? Number(year) : undefined, month ? Number(month) : undefined);
  }
}

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller({ path: 'dashboard', version: '1' })
export class DashboardController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  summary() {
    return this.reports.dashboard();
  }
}
