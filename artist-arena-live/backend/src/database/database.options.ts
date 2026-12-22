import { join } from "path";
import { PostgresConnectionOptions } from "typeorm/driver/postgres/PostgresConnectionOptions";
import { BattleEntity } from "../battles/entities/battle.entity";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { UserIdentityEntity } from "../auth/entities/user-identity.entity";
import { LiveSessionEntity } from "../livekit/entities/live-session.entity";
import { ArtworkSubmissionEntity } from "../submissions/entities/artwork-submission.entity";
import { AiJudgingResultEntity } from "../submissions/entities/ai-judging-result.entity";
import { AudienceVoteEntity } from "../voting/entities/audience-vote.entity";
import { AudienceVoteSimulationEntity } from "../voting/entities/audience-vote-simulation.entity";
import { AudienceVotingSessionEntity } from "../voting/entities/audience-voting-session.entity";
import { LIVE_ARENA_SCHEMA } from "./database.constants";

export function getLiveArenaDatabaseOptions(
  url: string,
): PostgresConnectionOptions {
  return {
    type: "postgres",
    url,
    schema: LIVE_ARENA_SCHEMA,
    entities: [
      BattleEntity,
      BattleParticipantEntity,
      LiveSessionEntity,
      ArtworkSubmissionEntity,
      AiJudgingResultEntity,
      AudienceVoteEntity,
      AudienceVoteSimulationEntity,
      AudienceVotingSessionEntity,
      UserIdentityEntity,
    ],
    migrations: [join(__dirname, "migrations/*{.js,.ts}")],
    migrationsTableName: "typeorm_migrations",
    migrationsRun: false,
    synchronize: false,
    uuidExtension: "pgcrypto",
    installExtensions: false,
    connectTimeoutMS: 10000,
    extra: { max: 5 },
  };
}
