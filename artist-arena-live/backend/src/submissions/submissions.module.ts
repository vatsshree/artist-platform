import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthModule } from "../auth/auth.module";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { BattleEntity } from "../battles/entities/battle.entity";
import { LiveKitModule } from "../livekit/livekit.module";
import { LiveSessionEntity } from "../livekit/entities/live-session.entity";
import { ArtworkSubmissionEntity } from "./entities/artwork-submission.entity";
import { AiJudgingResultEntity } from "./entities/ai-judging-result.entity";
import { ArtworkSubmissionsController } from "./artwork-submissions.controller";
import { ArtworkSubmissionsService } from "./artwork-submissions.service";
import { AiJudgingService } from "./ai-judging.service";

@Module({
  imports: [
    ConfigModule,
    AuthModule,
    LiveKitModule,
    TypeOrmModule.forFeature([
      ArtworkSubmissionEntity,
      AiJudgingResultEntity,
      BattleEntity,
      BattleParticipantEntity,
      LiveSessionEntity,
    ]),
  ],
  controllers: [ArtworkSubmissionsController],
  providers: [ArtworkSubmissionsService, AiJudgingService],
})
export class SubmissionsModule {}
