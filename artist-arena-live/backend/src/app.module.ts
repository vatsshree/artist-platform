import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { DatabaseModule } from "./database/database.module";
import { HealthModule } from "./health/health.module";
import { AuthModule } from "./auth/auth.module";
import { BattlesModule } from "./battles/battles.module";
import { LiveKitModule } from "./livekit/livekit.module";
import { SubmissionsModule } from "./submissions/submissions.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    AuthModule,
    BattlesModule,
    LiveKitModule,
    SubmissionsModule,
    HealthModule,
  ],
})
export class AppModule {}
