import {
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  Column,
} from "typeorm";
import { LIVE_ARENA_SCHEMA } from "../../database/database.constants";
import {
  BattleCategory,
  BattleStatus,
  CompetitionFormat,
} from "../enums/battle.enums";

@Entity({ name: "battles", schema: LIVE_ARENA_SCHEMA })
@Index("idx_battles_status_category_created_at", ["status", "category", "createdAt"])
@Index("idx_battles_creator_user_id", ["creatorUserId"])
export class BattleEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "creator_user_id" })
  creatorUserId!: string;

  @Column({ type: "varchar", length: 120 })
  title!: string;

  @Column({ type: "text", nullable: true })
  description!: string | null;

  @Column({ type: "varchar", length: 32 })
  category!: BattleCategory;

  @Column({ type: "smallint", name: "duration_minutes" })
  durationMinutes!: number;

  @Column({ type: "varchar", length: 32, name: "competition_format" })
  competitionFormat!: CompetitionFormat;

  @Column({ type: "text", nullable: true, name: "entry_requirements" })
  entryRequirements!: string | null;

  @Column({ type: "varchar", length: 24, default: BattleStatus.OPEN })
  status!: BattleStatus;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamptz", name: "updated_at" })
  updatedAt!: Date;
}
