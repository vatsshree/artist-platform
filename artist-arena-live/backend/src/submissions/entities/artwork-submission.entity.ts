import {
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Column,
} from "typeorm";
import { LIVE_ARENA_SCHEMA } from "../../database/database.constants";

@Entity({ name: "artwork_submissions", schema: LIVE_ARENA_SCHEMA })
@Index("uq_artwork_submissions_battle_artist", ["battleId", "artistId"], {
  unique: true,
})
@Index("uq_artwork_submissions_permanent_storage_path", ["permanentStoragePath"], {
  unique: true,
  where: '"permanent_storage_path" IS NOT NULL',
})
export class ArtworkSubmissionEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid", name: "battle_id" })
  battleId!: string;

  @Column({ type: "uuid", name: "artist_id" })
  artistId!: string;

  @Column({ type: "text", unique: true, name: "storage_path" })
  storagePath!: string;

  @Column({
    type: "text",
    nullable: true,
    name: "permanent_storage_path",
  })
  permanentStoragePath!: string | null;

  @Column({
    type: "timestamptz",
    nullable: true,
    name: "temporary_deleted_at",
  })
  temporaryDeletedAt!: Date | null;

  @CreateDateColumn({ type: "timestamptz", name: "submitted_at" })
  submittedAt!: Date;
}
