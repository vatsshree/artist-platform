import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { LIVE_ARENA_SCHEMA } from "../../database/database.constants";
import { CompetitionPhase, LiveSessionStatus } from "../live-session.enums";

@Entity({ name: "live_sessions", schema: LIVE_ARENA_SCHEMA })
@Index("idx_live_sessions_battle_created_at", ["battleId", "createdAt"])
@Index("uq_live_sessions_one_active_per_battle", ["battleId"], {
  unique: true,
  where: `"status" IN ('STARTING', 'LIVE', 'ENDING')`,
})
export class LiveSessionEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "battle_id" })
  battleId!: string;

  @Column({ type: "varchar", length: 128, unique: true, name: "room_name" })
  roomName!: string;

  @Column({
    type: "varchar",
    length: 16,
    default: LiveSessionStatus.STARTING,
  })
  status!: LiveSessionStatus;

  @Column({
    type: "varchar",
    length: 24,
    name: "competition_phase",
    default: CompetitionPhase.WAITING_FOR_READY,
  })
  competitionPhase!: CompetitionPhase;

  @Column({ type: "timestamptz", nullable: true, name: "creator_ready_at" })
  creatorReadyAt!: Date | null;

  @Column({ type: "timestamptz", nullable: true, name: "opponent_ready_at" })
  opponentReadyAt!: Date | null;

  @Column({
    type: "smallint",
    nullable: true,
    name: "competition_duration_minutes",
  })
  competitionDurationMinutes!: number | null;

  @Column({
    type: "smallint",
    nullable: true,
    name: "submission_duration_minutes",
  })
  submissionDurationMinutes!: number | null;

  @Column({
    type: "timestamptz",
    nullable: true,
    name: "competition_started_at",
  })
  competitionStartedAt!: Date | null;

  @Column({
    type: "timestamptz",
    nullable: true,
    name: "competition_ends_at",
  })
  competitionEndsAt!: Date | null;

  @Column({
    type: "timestamptz",
    nullable: true,
    name: "submission_started_at",
  })
  submissionStartedAt!: Date | null;

  @Column({
    type: "timestamptz",
    nullable: true,
    name: "submission_deadline_at",
  })
  submissionDeadlineAt!: Date | null;

  @Column({ type: "timestamptz", nullable: true, name: "started_at" })
  startedAt!: Date | null;

  @Column({ type: "timestamptz", nullable: true, name: "ended_at" })
  endedAt!: Date | null;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamptz", name: "updated_at" })
  updatedAt!: Date;
}
