import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateTaxCodeDto {
  @ApiProperty({ example: 'PPN_OUT_11' })
  @IsString()
  code: string;

  @ApiProperty({ example: 'PPN Keluaran 11%' })
  @IsString()
  name: string;

  @ApiProperty({ enum: ['PPN_IN', 'PPN_OUT', 'PPH_WHT', 'E_METERAI', 'LAINNYA'] })
  @IsString()
  type: string;

  @ApiProperty({ enum: ['in', 'out', 'none'] })
  @IsString()
  direction: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  gl_account_id?: string;

  @ApiPropertyOptional({ example: 11 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  rate?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  inclusive?: boolean;

  @ApiPropertyOptional({ example: '2022-04-01' })
  @IsOptional()
  @IsDateString()
  effective_from?: string;
}

export class AddTaxRateDto {
  @ApiProperty({ example: 11 })
  @IsNumber()
  @Min(0)
  rate: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  inclusive?: boolean;

  @ApiProperty({ example: '2025-01-01' })
  @IsDateString()
  effective_from: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effective_to?: string;
}
