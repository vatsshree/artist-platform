import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { MailService } from '../mail/mail.service';
import { verificationCodeTemplate } from '../mail/templates/verification-code.template';
import { UserEntity } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

type VerificationResult =
  | { status: 'VERIFIED'; user: UserEntity }
  | { status: 'INVALID' }
  | { status: 'EXPIRED' }
  | { status: 'ATTEMPTS_EXHAUSTED' }
  | { status: 'ALREADY_VERIFIED' };

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async register(registerDto: RegisterDto) {
    const email = this.normalizeEmail(registerDto.email);
    const existingEmail = await this.usersService.findByEmail(email);
    if (existingEmail) {
      throw new ConflictException(
        existingEmail.emailVerified
          ? 'Email is already registered'
          : 'Registration is pending. Verify your email or request a new code.',
      );
    }

    const existingUsername = await this.usersService.findByUsername(
      registerDto.username,
    );
    if (existingUsername) {
      throw new ConflictException('Username is already taken');
    }

    const hashedPassword = await bcrypt.hash(registerDto.password, 10);
    await this.usersService.create({
      username: registerDto.username,
      email,
      password: hashedPassword,
      emailVerified: false,
    });

    await this.issueVerificationCode(email);
    return {
      message: 'Verification code sent. Check your email to finish registration.',
      email,
    };
  }

  async verifyEmail(emailInput: string, code: string) {
    const email = this.normalizeEmail(emailInput);
    const attemptsLimit = this.getPositiveSetting('OTP_MAX_ATTEMPTS', 5, 10);
    const verification = await this.dataSource.transaction(
      async (manager): Promise<VerificationResult> => {
        const repository = manager.getRepository(UserEntity);
        const user = await repository
          .createQueryBuilder('user')
          .setLock('pessimistic_write')
          .where('LOWER(user.email) = LOWER(:email)', { email })
          .addSelect('user.emailOtpHash')
          .addSelect('user.emailOtpExpiresAt')
          .addSelect('user.emailOtpAttempts')
          .addSelect('user.emailOtpLastSentAt')
          .getOne();

        if (!user || !user.emailOtpHash || !user.emailOtpExpiresAt) {
          return { status: user?.emailVerified ? 'ALREADY_VERIFIED' : 'INVALID' };
        }
        if (user.emailVerified) {
          return { status: 'ALREADY_VERIFIED' };
        }

        if (user.emailOtpExpiresAt.getTime() <= Date.now()) {
          this.clearVerificationCode(user);
          await repository.save(user);
          return { status: 'EXPIRED' };
        }
        if (user.emailOtpAttempts >= attemptsLimit) {
          this.clearVerificationCode(user);
          await repository.save(user);
          return { status: 'ATTEMPTS_EXHAUSTED' };
        }

        const expectedHash = Buffer.from(user.emailOtpHash, 'hex');
        const actualHash = Buffer.from(this.hashCode(email, code), 'hex');
        if (
          expectedHash.length !== actualHash.length ||
          !timingSafeEqual(expectedHash, actualHash)
        ) {
          user.emailOtpAttempts += 1;
          const attemptsExhausted = user.emailOtpAttempts >= attemptsLimit;
          if (attemptsExhausted) {
            this.clearVerificationCode(user);
          }
          await repository.save(user);
          return {
            status: attemptsExhausted ? 'ATTEMPTS_EXHAUSTED' : 'INVALID',
          };
        }

        user.emailVerified = true;
        this.clearVerificationCode(user, true);
        await repository.save(user);
        return { status: 'VERIFIED', user };
      },
    );

    if (verification.status === 'INVALID') {
      throw new UnauthorizedException('Invalid verification code');
    }
    if (verification.status === 'EXPIRED') {
      throw new BadRequestException(
        'Verification code expired. Request a new code.',
      );
    }
    if (verification.status === 'ATTEMPTS_EXHAUSTED') {
      throw new HttpException(
        'Too many incorrect codes. Request a new verification code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (verification.status === 'ALREADY_VERIFIED') {
      throw new ConflictException('Email is already verified. Please sign in.');
    }

    return this.createAuthResponse(verification.user, 'Email verified');
  }

  async resendVerificationCode(emailInput: string) {
    const email = this.normalizeEmail(emailInput);
    const result = await this.issueVerificationCode(email);
    if (result === 'COOLDOWN') {
      throw new HttpException(
        'Please wait before requesting another verification code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return {
      message: 'If this account needs verification, a code has been sent.',
    };
  }

  async login(loginDto: LoginDto) {
    const user = await this.usersService.findByEmailWithPassword(
      this.normalizeEmail(loginDto.email),
    );
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isMatch = await bcrypt.compare(loginDto.password, user.password);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (user.emailVerified !== true) {
      throw new ForbiddenException(
        'Please verify your email before signing in.',
      );
    }

    return this.createAuthResponse(user, 'Login successful');
  }

  private async issueVerificationCode(
    email: string,
  ): Promise<'SENT' | 'NOOP' | 'COOLDOWN'> {
    const cooldownSeconds = this.getPositiveSetting(
      'OTP_RESEND_COOLDOWN',
      60,
      3600,
    );
    const expiryMinutes = this.getPositiveSetting(
      'OTP_EXPIRY_MINUTES',
      5,
      60,
    );
    const code = randomInt(100_000, 1_000_000).toString();
    const issued = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(UserEntity);
      const user = await repository
        .createQueryBuilder('user')
        .setLock('pessimistic_write')
        .where('LOWER(user.email) = LOWER(:email)', { email })
        .addSelect('user.emailOtpHash')
        .addSelect('user.emailOtpExpiresAt')
        .addSelect('user.emailOtpAttempts')
        .addSelect('user.emailOtpLastSentAt')
        .getOne();
      if (!user || user.emailVerified) return { status: 'NOOP' as const };

      const now = new Date();
      if (
        user.emailOtpLastSentAt &&
        now.getTime() - user.emailOtpLastSentAt.getTime() <
          cooldownSeconds * 1000
      ) {
        return { status: 'COOLDOWN' as const };
      }

      user.emailOtpHash = this.hashCode(email, code);
      user.emailOtpExpiresAt = new Date(
        now.getTime() + expiryMinutes * 60_000,
      );
      user.emailOtpAttempts = 0;
      user.emailOtpLastSentAt = now;
      await repository.save(user);
      return { status: 'SENT' as const };
    });

    if (issued.status !== 'SENT') return issued.status;

    await this.mail.send({
      to: email,
      subject: 'Your Artist Arena verification code',
      html: verificationCodeTemplate(code, expiryMinutes),
    });
    return 'SENT';
  }

  private hashCode(email: string, code: string): string {
    const secret = this.config.get<string>('OTP_SECRET');
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new InternalServerErrorException(
        'Email verification is not configured correctly.',
      );
    }
    return createHmac('sha256', secret)
      .update(`${email}:${code}`)
      .digest('hex');
  }

  private getPositiveSetting(
    key: string,
    defaultValue: number,
    maximum: number,
  ): number {
    const configured = this.config.get<string | number>(key);
    const value = configured === undefined ? defaultValue : Number(configured);
    if (!Number.isInteger(value) || value < 1 || value > maximum) {
      throw new InternalServerErrorException(
        `${key} must be an integer from 1 to ${maximum}.`,
      );
    }
    return value;
  }

  private clearVerificationCode(
    user: UserEntity,
    clearCooldown = false,
  ): void {
    user.emailOtpHash = null;
    user.emailOtpExpiresAt = null;
    user.emailOtpAttempts = 0;
    if (clearCooldown) user.emailOtpLastSentAt = null;
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private async createAuthResponse(user: UserEntity, message: string) {
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      username: user.username,
      emailVerified: true,
    });
    return {
      message,
      accessToken,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        emailVerified: true,
        bio: user.bio,
        avatarUrl: user.avatarUrl,
      },
    };
  }
}
