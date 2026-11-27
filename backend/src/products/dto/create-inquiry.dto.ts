import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class CreateInquiryDto {
  @IsString()
  @IsNotEmpty()
  buyerEmail!: string;

  @IsString()
  @IsNotEmpty()
  shippingLocation!: string;

  @IsString()
  @IsOptional()
  extraRequirements?: string;

  @IsString()
  @IsOptional()
  paymentMethod?: string; // 'COD' | 'SPLIT_50_50'
}
