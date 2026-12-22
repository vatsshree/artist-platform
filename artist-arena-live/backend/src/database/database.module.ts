import { Global, Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DatabaseService } from "./database.service";
import { RedisService } from "./redis.service";
import { getLiveArenaDatabaseOptions } from "./database.options";

@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...getLiveArenaDatabaseOptions(
          config.getOrThrow<string>("DATABASE_URL"),
        ),
        manualInitialization: true,
        retryAttempts: 1,
      }),
    }),
  ],
  providers: [DatabaseService, RedisService],
  exports: [DatabaseService, RedisService, TypeOrmModule],
})
export class DatabaseModule {}
