import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray, IsDateString, IsNumber, IsOptional, IsString, Min, ValidateNested,
} from 'class-validator';

export class InvoiceItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  product_id?: string;

  @ApiProperty({ example: 'Jasa implementasi sistem' })
  @IsString()
  description: string;

  @ApiProperty({ default: 1 })
  @IsNumber()
  @Min(0.0001)
  qty: number;

  @ApiPropertyOptional({ default: 'pcs' })
  @IsOptional()
  @IsString()
  uom?: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  unit_price: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  @ApiPropertyOptional({ description: 'tax_code id — PPN dsb' })
  @IsOptional()
  @IsString()
  tax_code_id?: string;

  @ApiPropertyOptional({ description: 'Revenue account override' })
  @IsOptional()
  @IsString()
  revenue_account_id?: string;
}

export class CreateInvoiceDto {
  @ApiProperty()
  @IsString()
  customer_id: string;

  @ApiProperty({ example: '2025-11-15' })
  @IsDateString()
  invoice_date: string;

  @ApiPropertyOptional({ description: 'Default: invoice_date + customer.payment_terms' })
  @IsOptional()
  @IsDateString()
  due_date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ description: 'Biaya lainnya (ditambahkan ke total)' })
  @IsOptional()
  other_cost?: number;

  @ApiProperty({ type: [InvoiceItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items: InvoiceItemDto[];
}

export class UpdateInvoiceDto extends CreateInvoiceDto {}
