import { IsEmail, IsNotEmpty, Matches } from 'class-validator';

export class VerifyEmailDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @Matches(/^\d{6}$/, { message: 'Verification code must be six digits' })
  code!: string;
}
