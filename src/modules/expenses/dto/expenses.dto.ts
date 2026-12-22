import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class ExpenseItemDto {
  @ApiProperty({ description: 'Expense GL account id' })
  @IsString()
  account_id: string;

  @ApiProperty()
  @IsString()
  description: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  amount: number;
}

export class CreateExpenseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contact_id?: string;

  @ApiProperty({ example: '2025-11-15' })
  @IsDateString()
  expense_date: string;

  @ApiPropertyOptional({ enum: ['cash', 'credit'], default: 'cash' })
  @IsOptional()
  @IsString()
  payment_method?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cash_account_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ description: 'Nama vendor/penerima (free text)' })
  @IsOptional()
  @IsString()
  payee?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_reimbursable?: boolean;

  @ApiPropertyOptional({ default: 0, description: 'PPN Masukan' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  tax_total?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ type: [ExpenseItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExpenseItemDto)
  items: ExpenseItemDto[];
}
