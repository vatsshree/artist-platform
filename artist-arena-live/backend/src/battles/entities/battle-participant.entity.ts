import {
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Column,
} from "typeorm";
import { LIVE_ARENA_SCHEMA } from "../../database/database.constants";
import {
  BattleParticipantRole,
  BattleParticipantStatus,
} from "../enums/battle.enums";

@Entity({ name: "battle_participants", schema: LIVE_ARENA_SCHEMA })
@Index("uq_battle_participants_battle_user", ["battleId", "userId"], {
  unique: true,
})
@Index("idx_battle_participants_user_status", ["userId", "status"])
export class BattleParticipantEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "battle_id" })
  battleId!: string;

  @Column({ type: "uuid", name: "user_id" })
  userId!: string;

  @Column({ type: "varchar", length: 16 })
  role!: BattleParticipantRole;

  @Column({ type: "varchar", length: 16 })
  status!: BattleParticipantStatus;

  @CreateDateColumn({ type: "timestamptz", name: "joined_at" })
  joinedAt!: Date;
}
