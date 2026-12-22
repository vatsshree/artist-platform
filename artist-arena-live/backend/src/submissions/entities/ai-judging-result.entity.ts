import {
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  Column,
} from "typeorm";
import { LIVE_ARENA_SCHEMA } from "../../database/database.constants";

export enum AiJudgingStatus {
  PROCESSING = "PROCESSING",
  FAILED = "FAILED",
  SUCCEEDED = "SUCCEEDED",
}

@Entity({ name: "ai_judging_results", schema: LIVE_ARENA_SCHEMA })
@Index("uq_ai_judging_results_battle", ["battleId"], { unique: true })
@Index("idx_ai_judging_results_processing", ["updatedAt"], {
  where: `"status" = 'PROCESSING'`,
})
export class AiJudgingResultEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "battle_id" })
  battleId!: string;

  @Column({ type: "varchar", length: 16 })
  status!: AiJudgingStatus;

  @Column({ type: "integer", name: "attempt_count", default: 0 })
  attemptCount!: number;

  @Column({
    type: "timestamptz",
    nullable: true,
    name: "attempt_started_at",
  })
  attemptStartedAt!: Date | null;

  @Column({ type: "text", nullable: true, name: "failure_reason" })
  failureReason!: string | null;

  @Column({ type: "jsonb", nullable: true, name: "evaluation_result" })
  evaluationResult!: Record<string, unknown> | null;

  @Column({ type: "timestamptz", nullable: true, name: "evaluated_at" })
  evaluatedAt!: Date | null;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamptz", name: "updated_at" })
  updatedAt!: Date;
}
