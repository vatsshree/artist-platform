import { ConfigModule } from "@nestjs/config";
import { DataSource } from "typeorm";
import { getLiveArenaDatabaseOptions } from "./database.options";

ConfigModule.forRoot({ isGlobal: true });

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL must be configured before running migrations");
}

export default new DataSource(getLiveArenaDatabaseOptions(databaseUrl));
