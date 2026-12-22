import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateCompanyDto {
  @ApiProperty({ example: 'PT Contoh Jaya' })
  @IsString()
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  legal_name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  npwp?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  pkp_status?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nib?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  website?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  date_format?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  number_format?: string;
}

export class UpdateCompanyDto extends CreateCompanyDto {
  @ApiPropertyOptional({ default: 'IDR' })
  @IsOptional()
  @IsString()
  base_currency?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  fiscal_year_start?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  logo_url?: string;
}

export class PreferencesDto {
  @ApiPropertyOptional({ enum: ['accrual', 'cash'], default: 'accrual' })
  @IsOptional()
  @IsString()
  basis?: string;

  @ApiPropertyOptional({ enum: ['FIFO', 'WAVG'], default: 'FIFO' })
  @IsOptional()
  @IsString()
  inventory_method?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  fiscal_year_start?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  pkp_status?: boolean;
}

export class CoaTemplateDto {
  @ApiPropertyOptional({ enum: ['standard'], default: 'standard' })
  @IsOptional()
  @IsString()
  template?: string;
}
