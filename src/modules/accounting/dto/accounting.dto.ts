import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray, IsBoolean, IsDateString, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Min, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateAccountDto {
  @ApiProperty({ example: '1-1130' })
  @IsString()
  code: string;

  @ApiProperty({ example: 'Bank BRI' })
  @IsString()
  name: string;

  @ApiProperty({ example: 'ASSET' })
  @IsString()
  category_code: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  parent_code?: string;

  @ApiPropertyOptional({ enum: ['D', 'C'] })
  @IsOptional()
  @IsString()
  normal_balance?: 'D' | 'C';

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_header?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateAccountDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class JournalLineDto {
  @ApiProperty()
  @IsString()
  account_id: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  debit?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  credit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contact_id?: string;
}

export class CreateJournalDto {
  @ApiProperty({ example: '2025-11-15' })
  @IsDateString()
  txn_date: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reference?: string;

  @ApiProperty({ type: [JournalLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JournalLineDto)
  lines: JournalLineDto[];
}

export class CreatePeriodDto {
  @ApiProperty({ example: '2025-01-01' })
  @IsDateString()
  start_date: string;

  @ApiProperty({ example: '2025-12-31' })
  @IsDateString()
  end_date: string;
}

export class UpdateNumberingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  prefix?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  next_number?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  padding?: number;

  @ApiPropertyOptional({ enum: ['none', 'monthly', 'yearly'] })
  @IsOptional()
  @IsString()
  reset_policy?: string;
}
