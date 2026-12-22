import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from "typeorm";
import { LIVE_ARENA_SCHEMA } from "../../database/database.constants";
import { AudienceOutcome, AudienceVoteScenario } from "../audience-voting.enums";

@Entity({ name: "audience_vote_simulations", schema: LIVE_ARENA_SCHEMA })
@Index("idx_audience_vote_simulations_battle_created", ["battleId", "createdAt"])
export class AudienceVoteSimulationEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "battle_id" })
  battleId!: string;

  @Column({ type: "varchar", length: 24 })
  scenario!: AudienceVoteScenario;

  @Column({ type: "integer", name: "artist_a_votes" })
  artistAVotes!: number;

  @Column({ type: "integer", name: "artist_b_votes" })
  artistBVotes!: number;

  @Column({ type: "integer", name: "total_valid_votes" })
  totalValidVotes!: number;

  @Column({ type: "varchar", length: 24 })
  outcome!: AudienceOutcome;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt!: Date;
}
