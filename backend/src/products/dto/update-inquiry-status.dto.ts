import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { InquiryStatus } from '../entities/inquiry.entity';

export class UpdateInquiryStatusDto {
  @IsEnum(InquiryStatus)
  @IsNotEmpty()
  status!: InquiryStatus;

  @IsString()
  @IsOptional()
  courierName?: string;

  @IsString()
  @IsOptional()
  trackingNumber?: string;
}
