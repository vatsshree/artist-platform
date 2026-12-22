import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthModule } from "../auth/auth.module";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { BattleEntity } from "../battles/entities/battle.entity";
import { LiveSessionEntity } from "./entities/live-session.entity";
import { LiveArenaGateway } from "./live-arena.gateway";
import { LiveKitService } from "./livekit.service";
import { LiveSessionsController } from "./live-sessions.controller";
import { LiveSessionsService } from "./live-sessions.service";
import { AudienceVoteEntity } from "../voting/entities/audience-vote.entity";
import { AudienceVoteSimulationEntity } from "../voting/entities/audience-vote-simulation.entity";
import { AudienceVotingSessionEntity } from "../voting/entities/audience-voting-session.entity";
import {
  AudienceVoteSimulatorController,
  AudienceVotingController,
} from "../voting/audience-voting.controller";
import { AudienceVotingService } from "../voting/audience-voting.service";

@Module({
  imports: [
    ConfigModule,
    AuthModule,
    TypeOrmModule.forFeature([
      BattleEntity,
      BattleParticipantEntity,
      LiveSessionEntity,
      AudienceVoteEntity,
      AudienceVoteSimulationEntity,
      AudienceVotingSessionEntity,
    ]),
  ],
  controllers: [
    LiveSessionsController,
    AudienceVotingController,
    AudienceVoteSimulatorController,
  ],
  providers: [
    LiveKitService,
    LiveSessionsService,
    LiveArenaGateway,
    AudienceVotingService,
  ],
  exports: [
    LiveKitService,
    LiveSessionsService,
    LiveArenaGateway,
    AudienceVotingService,
  ],
})
export class LiveKitModule {}
