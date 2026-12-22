import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/users.service';
import { JwtStrategy } from './jwt.strategy';

describe('Main platform JWT email verification', () => {
  const id = 'b6f8ef87-61db-477b-9000-60b0dca71a10';

  it.each([false, null])(
    'rejects a user whose emailVerified value is %s',
    async (emailVerified) => {
      const users = {
        findById: jest.fn().mockResolvedValue({ id, emailVerified }),
      };
      const config = { getOrThrow: jest.fn().mockReturnValue('test-secret') };
      const strategy = new JwtStrategy(
        config as unknown as ConfigService,
        users as unknown as UsersService,
      );

      await expect(strategy.validate({ sub: id })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    },
  );
});
