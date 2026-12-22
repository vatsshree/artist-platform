import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { LIVE_ARENA_SCHEMA } from "../../database/database.constants";
import { AudienceOutcome, AudienceVotingStatus } from "../audience-voting.enums";

@Entity({ name: "audience_voting_sessions", schema: LIVE_ARENA_SCHEMA })
@Index("uq_audience_voting_sessions_battle", ["battleId"], { unique: true })
@Index("idx_audience_voting_sessions_pending", ["createdAt"], {
  where: `"status" = 'PENDING'`,
})
@Index("idx_audience_voting_sessions_open_deadline", ["deadlineAt"], {
  where: `"status" = 'OPEN'`,
})
export class AudienceVotingSessionEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "battle_id" })
  battleId!: string;

  @Column({ type: "uuid", name: "artist_a_id" })
  artistAId!: string;

  @Column({ type: "uuid", name: "artist_b_id" })
  artistBId!: string;

  @Column({ type: "varchar", length: 16, default: AudienceVotingStatus.PENDING })
  status!: AudienceVotingStatus;

  @Column({ type: "integer", name: "connected_spectators_at_start", default: 0 })
  connectedSpectatorsAtStart!: number;

  @Column({ type: "timestamptz", nullable: true, name: "opened_at" })
  openedAt!: Date | null;

  @Column({ type: "timestamptz", nullable: true, name: "deadline_at" })
  deadlineAt!: Date | null;

  @Column({ type: "timestamptz", nullable: true, name: "closed_at" })
  closedAt!: Date | null;

  @Column({ type: "integer", name: "artist_a_votes", default: 0 })
  artistAVotes!: number;

  @Column({ type: "integer", name: "artist_b_votes", default: 0 })
  artistBVotes!: number;

  @Column({ type: "numeric", precision: 5, scale: 2, name: "artist_a_percentage", default: 0 })
  artistAPercentage!: number;

  @Column({ type: "numeric", precision: 5, scale: 2, name: "artist_b_percentage", default: 0 })
  artistBPercentage!: number;

  @Column({ type: "integer", name: "total_valid_votes", default: 0 })
  totalValidVotes!: number;

  @Column({ type: "varchar", length: 24, nullable: true })
  outcome!: AudienceOutcome | null;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamptz", name: "updated_at" })
  updatedAt!: Date;
}
