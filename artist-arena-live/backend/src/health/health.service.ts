import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../database/database.service";
import { RedisService } from "../database/redis.service";

@Injectable()
export class HealthService {
  constructor(
    @Inject(DatabaseService)
    private readonly database: Pick<DatabaseService, "checkConnection">,
    @Inject(RedisService)
    private readonly redis: Pick<RedisService, "checkConnection">,
  ) {}

  async check(): Promise<{ status: "healthy"; service: string }> {
    await this.database.checkConnection();
    await this.redis.checkConnection();

    return {
      status: "healthy",
      service: "artist-arena-live-backend",
    };
  }
}
