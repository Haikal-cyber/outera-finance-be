import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsNumber, IsOptional, IsString, ValidateNested } from 'class-validator';

export class StockOpnameItemDto {
  @ApiProperty()
  @IsString()
  product_id!: string;

  @ApiProperty()
  @IsNumber()
  physical_qty!: number;
}

export class CreateStockOpnameDto {
  @ApiProperty({ example: '2025-11-30' })
  @IsDateString()
  opname_date!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ type: [StockOpnameItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockOpnameItemDto)
  items!: StockOpnameItemDto[];
}
