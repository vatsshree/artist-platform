import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { isUUID } from "class-validator";
import { Repository } from "typeorm";
import { UserIdentityEntity } from "../entities/user-identity.entity";

interface ArtistArenaJwtPayload {
  sub?: unknown;
  emailVerified?: unknown;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(UserIdentityEntity)
    private readonly users: Repository<UserIdentityEntity>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>("JWT_SECRET"),
    });
  }

  async validate(payload: ArtistArenaJwtPayload): Promise<{ id: string }> {
    if (
      typeof payload.sub !== "string" ||
      !isUUID(payload.sub) ||
      payload.emailVerified !== true
    ) {
      throw new UnauthorizedException("Invalid Artist Arena user identity");
    }

    const user = await this.users.findOne({
      where: { id: payload.sub },
      select: { id: true },
    });

    if (!user) {
      throw new UnauthorizedException("Artist Arena user no longer exists");
    }

    return { id: user.id };
  }
}
