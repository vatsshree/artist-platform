import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PassportModule } from "@nestjs/passport";
import { TypeOrmModule } from "@nestjs/typeorm";
import { UserIdentityEntity } from "./entities/user-identity.entity";
import { JwtStrategy } from "./strategies/jwt.strategy";

@Module({
  imports: [
    ConfigModule,
    PassportModule.register({ defaultStrategy: "jwt" }),
    TypeOrmModule.forFeature([UserIdentityEntity]),
  ],
  providers: [JwtStrategy],
  exports: [PassportModule],
})
export class AuthModule {}
