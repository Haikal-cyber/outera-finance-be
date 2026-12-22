import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateCashAccountDto {
  @ApiProperty({ description: 'GL account id (aset kas/bank)' })
  @IsString()
  account_id: string;

  @ApiProperty({ enum: ['cash', 'bank', 'giro'], default: 'bank' })
  @IsString()
  type: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bank_name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  account_no?: string;
}

export class CreateCashTransactionDto {
  @ApiProperty()
  @IsString()
  cash_account_id: string;

  @ApiProperty({ example: '2025-11-15' })
  @IsDateString()
  txn_date: string;

  @ApiProperty({ enum: ['in', 'out'] })
  @IsString()
  direction: 'in' | 'out';

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  amount: number;

  @ApiPropertyOptional({ description: 'Offset GL account id (pendapatan/beban lain)' })
  @IsOptional()
  @IsString()
  account_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contact_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateTransferDto {
  @ApiProperty()
  @IsString()
  from_account_id: string;

  @ApiProperty()
  @IsString()
  to_account_id: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  amount: number;

  @ApiProperty({ example: '2025-11-15' })
  @IsDateString()
  txn_date: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}
