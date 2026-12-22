import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";
import { getNumericConfig } from "../config/configuration";

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis | undefined;

  constructor(config: ConfigService) {
    const host = config.get<string>("REDIS_HOST");

    if (host) {
      this.client = new Redis({
        host,
        port: getNumericConfig(config, "REDIS_PORT", 6380),
        password: config.get<string>("REDIS_PASSWORD"),
        lazyConnect: true,
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      });
      this.client.on("error", (error) => {
        this.logger.warn(`Redis client error: ${error.message}`);
      });
    }
  }

  async onModuleInit(): Promise<void> {
    if (this.client) {
      try {
        await this.checkConnection();
        this.logger.log("Redis connection established");
      } catch (error) {
        this.logger.error(
          "Redis is configured but currently unavailable",
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      this.client.disconnect();
    }
  }

  async checkConnection(): Promise<void> {
    if (!this.client) {
      return;
    }

    try {
      if (this.client.status === "wait" || this.client.status === "end") {
        await this.client.connect();
      }
      await this.client.ping();
    } catch (error) {
      this.logger.error(
        "Redis health check failed",
        error instanceof Error ? error.stack : String(error),
      );
      throw new ServiceUnavailableException("Redis connectivity check failed");
    }
  }
}
