import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class BillItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  product_id?: string;

  @ApiProperty()
  @IsString()
  description: string;

  @ApiProperty({ default: 1 })
  @IsNumber()
  @Min(0.0001)
  qty: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  unit_price: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tax_code_id?: string;

  @ApiPropertyOptional({ description: 'Expense/asset account override' })
  @IsOptional()
  @IsString()
  account_id?: string;
}

export class CreateBillDto {
  @ApiProperty()
  @IsString()
  supplier_id: string;

  @ApiProperty({ example: '2025-11-15' })
  @IsDateString()
  invoice_date: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  due_date?: string;

  @ApiPropertyOptional({ description: 'Nomor invoice dari supplier' })
  @IsOptional()
  @IsString()
  supplier_invoice_no?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ type: [BillItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BillItemDto)
  items: BillItemDto[];
}
