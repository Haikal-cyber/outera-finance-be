import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class PayableAllocationDto {
  @ApiProperty()
  @IsString()
  invoice_id: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  amount: number;
}

export class PayableDeductionDto {
  @ApiPropertyOptional({ enum: ['tax_withholding', 'admin_fee', 'fx_diff', 'discount', 'other'] })
  @IsOptional()
  @IsString()
  kind?: string;

  @ApiProperty({ description: 'akun lawan potongan (kewajiban/pendapatan/beban)' })
  @IsString()
  account_id: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  amount: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateSupplierPaymentDto {
  @ApiProperty()
  @IsString()
  supplier_id: string;

  @ApiProperty({ example: '2025-11-15' })
  @IsDateString()
  payment_date: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  amount: number;

  @ApiPropertyOptional({ enum: ['transfer', 'cash', 'giro', 'other'], default: 'transfer' })
  @IsOptional()
  @IsString()
  method?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cash_account_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ type: [PayableAllocationDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PayableAllocationDto)
  allocations?: PayableAllocationDto[];

  @ApiPropertyOptional({ type: [PayableDeductionDto], description: 'Potongan (PPh dipotong, selisih kurs, admin) — menambah kapasitas pelunasan' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PayableDeductionDto)
  deductions?: PayableDeductionDto[];
}
