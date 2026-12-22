import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class AllocationDto {
  @ApiProperty()
  @IsString()
  invoice_id: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  amount: number;
}

export class PaymentDeductionDto {
  @ApiPropertyOptional({ enum: ['admin_fee', 'fx_diff', 'tax_withholding', 'discount', 'other'] })
  @IsOptional()
  @IsString()
  kind?: string;

  @ApiProperty({ description: 'akun lawan potongan (beban/aset/kewajiban)' })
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

export class CreatePaymentDto {
  @ApiProperty()
  @IsString()
  customer_id: string;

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

  @ApiPropertyOptional({ description: 'cash_account id — akun kas/bank penerima' })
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

  @ApiPropertyOptional({ type: [AllocationDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationDto)
  allocations?: AllocationDto[];

  @ApiPropertyOptional({ type: [PaymentDeductionDto], description: 'Potongan (admin bank, selisih kurs, pajak, diskon) — menambah kapasitas pelunasan' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentDeductionDto)
  deductions?: PaymentDeductionDto[];
}
