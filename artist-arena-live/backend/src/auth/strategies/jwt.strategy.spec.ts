import { UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Repository } from "typeorm";
import { UserIdentityEntity } from "../entities/user-identity.entity";
import { JwtStrategy } from "./jwt.strategy";

describe("Artist Arena JWT verification claim", () => {
  const id = "b6f8ef87-61db-477b-9000-60b0dca71a10";

  function createStrategy() {
    const users = { findOne: jest.fn().mockResolvedValue({ id }) };
    const config = { getOrThrow: jest.fn().mockReturnValue("test-secret") };
    return {
      strategy: new JwtStrategy(
        config as unknown as ConfigService,
        users as unknown as Repository<UserIdentityEntity>,
      ),
      users,
    };
  }

  it("rejects older tokens without the verified-email claim", async () => {
    const { strategy, users } = createStrategy();

    await expect(strategy.validate({ sub: id })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(users.findOne).not.toHaveBeenCalled();
  });

  it("accepts a main-platform token with a verified-email claim", async () => {
    const { strategy } = createStrategy();

    await expect(
      strategy.validate({ sub: id, emailVerified: true }),
    ).resolves.toEqual({ id });
  });
});
