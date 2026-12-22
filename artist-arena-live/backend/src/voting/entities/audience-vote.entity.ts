import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from "typeorm";
import { LIVE_ARENA_SCHEMA } from "../../database/database.constants";

@Entity({ name: "audience_votes", schema: LIVE_ARENA_SCHEMA })
@Check(
  "ck_audience_votes_simulation_identity",
  `("is_simulated" = false AND "spectator_id" IS NOT NULL AND "simulation_run_id" IS NULL AND "simulated_voter_id" IS NULL) OR ("is_simulated" = true AND "spectator_id" IS NULL AND "simulation_run_id" IS NOT NULL AND "simulated_voter_id" IS NOT NULL)`,
)
@Index("uq_audience_votes_battle_spectator", ["battleId", "spectatorId"], {
  unique: true,
  where: `"is_simulated" = false`,
})
@Index(
  "uq_audience_votes_simulation_voter",
  ["simulationRunId", "simulatedVoterId"],
  { unique: true, where: `"is_simulated" = true` },
)
export class AudienceVoteEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "battle_id" })
  battleId!: string;

  @Column({ type: "uuid", nullable: true, name: "spectator_id" })
  spectatorId!: string | null;

  @Column({ type: "uuid", name: "artist_id" })
  artistId!: string;

  @Column({ type: "boolean", name: "is_simulated", default: false })
  isSimulated!: boolean;

  @Column({ type: "uuid", nullable: true, name: "simulation_run_id" })
  simulationRunId!: string | null;

  @Column({ type: "uuid", nullable: true, name: "simulated_voter_id" })
  simulatedVoterId!: string | null;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt!: Date;
}
