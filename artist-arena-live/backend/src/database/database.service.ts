import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.connect();
      this.logger.log("Supabase PostgreSQL connection established");
    } catch (error) {
      this.logger.error(
        "Supabase PostgreSQL is currently unavailable",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.dataSource.isInitialized) {
      await this.dataSource.destroy();
    }
  }

  async checkConnection(): Promise<void> {
    try {
      await this.connect();
      await this.dataSource.query("SELECT 1");
    } catch (error) {
      this.logger.error(
        "PostgreSQL health check failed",
        error instanceof Error ? error.stack : String(error),
      );
      throw new ServiceUnavailableException("Database connectivity check failed");
    }
  }

  private async connect(): Promise<void> {
    if (!this.dataSource.isInitialized) {
      await this.dataSource.initialize();
    }
  }
}
