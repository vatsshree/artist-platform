import {
  ForbiddenException,
  HttpException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { createHmac } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { MailService } from '../mail/mail.service';
import { UserEntity } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

const email = 'artist@example.com';
const code = '482915';
const otpSecret = 'test-secret-with-at-least-32-bytes';

function createHarness(user: Partial<UserEntity>) {
  const account = Object.assign(new UserEntity(), {
    id: 'b6f8ef87-61db-477b-9000-60b0dca71a10',
    username: 'artist',
    email,
    password: 'password-hash',
    emailVerified: false,
    emailOtpHash: createHmac('sha256', otpSecret)
      .update(`${email}:${code}`)
      .digest('hex'),
    emailOtpExpiresAt: new Date(Date.now() + 5 * 60_000),
    emailOtpAttempts: 0,
    emailOtpLastSentAt: new Date(Date.now() - 61_000),
    ...user,
  });
  const queryBuilder = {
    setLock: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(account),
  };
  const repository = {
    createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    save: jest.fn(async (entity: UserEntity) => entity),
  };
  const manager = {
    getRepository: jest.fn().mockReturnValue(repository),
  };
  const dataSource = {
    transaction: jest.fn(
      async (callback: (transactionManager: EntityManager) => Promise<unknown>) =>
        callback(manager as unknown as EntityManager),
    ),
  };
  const usersService = {
    findByEmail: jest.fn().mockResolvedValue(account),
    findByUsername: jest.fn().mockResolvedValue(null),
    findByEmailWithPassword: jest.fn().mockResolvedValue(account),
    create: jest.fn().mockResolvedValue(account),
  };
  const jwt = { signAsync: jest.fn().mockResolvedValue('signed-token') };
  const mail = { send: jest.fn().mockResolvedValue(undefined) };
  const config = {
    get: jest.fn((key: string) => {
      const settings: Record<string, string> = {
        OTP_SECRET: otpSecret,
        OTP_EXPIRY_MINUTES: '5',
        OTP_RESEND_COOLDOWN: '60',
        OTP_MAX_ATTEMPTS: '5',
      };
      return settings[key];
    }),
  };
  return {
    account,
    service: new AuthService(
      usersService as unknown as UsersService,
      jwt as unknown as JwtService,
      config as unknown as ConfigService,
      mail as unknown as MailService,
      dataSource as unknown as DataSource,
    ),
    usersService,
    jwt,
    mail,
    repository,
  };
}

describe('AuthService email verification', () => {
  it('verifies a valid code, consumes it, and returns a verified-user token', async () => {
    const { account, service, jwt } = createHarness({});

    await expect(service.verifyEmail(email, code)).resolves.toMatchObject({
      accessToken: 'signed-token',
      user: { emailVerified: true },
    });

    expect(account.emailVerified).toBe(true);
    expect(account.emailOtpHash).toBeNull();
    expect(jwt.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({ emailVerified: true }),
    );
  });

  it('counts incorrect codes without consuming the current valid code', async () => {
    const { account, service, repository } = createHarness({});

    await expect(service.verifyEmail(email, '000000')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(account.emailOtpAttempts).toBe(1);
    expect(account.emailOtpHash).not.toBeNull();
    expect(repository.save).toHaveBeenCalledWith(account);
  });

  it('invalidates a code after five incorrect attempts', async () => {
    const { account, service } = createHarness({
      emailOtpAttempts: 4,
    });

    try {
      await service.verifyEmail(email, '000000');
      fail('Expected the attempt limit to reject');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    }

    expect(account.emailOtpHash).toBeNull();
    expect(account.emailOtpLastSentAt).not.toBeNull();
  });

  it('expires and invalidates expired codes', async () => {
    const { account, service } = createHarness({
      emailOtpExpiresAt: new Date(Date.now() - 1000),
    });

    await expect(service.verifyEmail(email, code)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    expect(account.emailOtpHash).toBeNull();
  });

  it('enforces the resend cooldown', async () => {
    const { service, mail } = createHarness({
      emailOtpLastSentAt: new Date(Date.now() - 10_000),
    });

    try {
      await service.resendVerificationCode(email);
      fail('Expected resend cooldown to reject');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    }
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('creates an unverified registration without issuing an auth token', async () => {
    const { service, usersService, jwt, mail } = createHarness({});
    usersService.findByEmail.mockResolvedValue(null);

    const result = await service.register({
      username: 'new-artist',
      email: ' New.Artist@Example.com ',
      password: 'password123',
    });

    expect(result).toMatchObject({ email: 'new.artist@example.com' });
    expect(result).not.toHaveProperty('accessToken');
    expect(usersService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new.artist@example.com',
        emailVerified: false,
      }),
    );
    expect(jwt.signAsync).not.toHaveBeenCalled();
    expect(mail.send).toHaveBeenCalled();
  });

  it('does not allow an unverified user to log in', async () => {
    const passwordHash = await bcrypt.hash('correct-password', 4);
    const { account, service, jwt } = createHarness({
      password: passwordHash,
      emailVerified: false,
    });
    account.password = passwordHash;

    await expect(
      service.login({ email, password: 'correct-password' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });
});
