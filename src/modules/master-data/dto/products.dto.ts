import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class ProductDto {
  @ApiPropertyOptional({ example: 'Jasa Konsultasi' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ enum: ['service', 'stock', 'non_stock', 'asset'] })
  @IsOptional()
  @IsString()
  type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'pcs' })
  @IsOptional()
  @IsString()
  unit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  unit_price?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  purchase_price?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  income_account_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expense_account_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  inventory_account_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class CreateProductDto extends ProductDto {
  @ApiProperty({ example: 'Jasa Konsultasi' })
  @IsString()
  declare name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;
}
