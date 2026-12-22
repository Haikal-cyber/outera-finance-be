import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class ContactDto {
  @ApiPropertyOptional({ example: 'CV Maju Jaya' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_customer?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_supplier?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  npwp?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  pkp_status?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  billing_address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  shipping_address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pic_name?: string;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @IsInt()
  @Min(0)
  payment_terms?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  credit_limit?: number;

  @ApiPropertyOptional({ example: 'transfer' })
  @IsOptional()
  @IsString()
  preferred_method?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateContactDto extends ContactDto {
  @ApiProperty({ example: 'CV Maju Jaya' })
  @IsString()
  declare name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;
}

export class UpdateContactDto extends ContactDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
