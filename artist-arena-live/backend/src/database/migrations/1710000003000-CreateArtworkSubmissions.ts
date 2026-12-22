import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateArtworkSubmissions1710000003000
  implements MigrationInterface
{
  name = "CreateArtworkSubmissions1710000003000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "live_arena"."artwork_submissions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "battle_id" uuid NOT NULL,
        "artist_id" uuid NOT NULL,
        "storage_path" text NOT NULL,
        "submitted_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_artwork_submissions" PRIMARY KEY ("id"),
        CONSTRAINT "uq_artwork_submissions_storage_path" UNIQUE ("storage_path"),
        CONSTRAINT "uq_artwork_submissions_battle_artist"
          UNIQUE ("battle_id", "artist_id"),
        CONSTRAINT "fk_artwork_submissions_battle"
          FOREIGN KEY ("battle_id") REFERENCES "live_arena"."battles"("id")
          ON DELETE CASCADE,
        CONSTRAINT "fk_artwork_submissions_artist"
          FOREIGN KEY ("artist_id") REFERENCES "public"."users"("id")
          ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_artwork_submissions_battle_submitted_at"
      ON "live_arena"."artwork_submissions" ("battle_id", "submitted_at")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS "live_arena"."artwork_submissions"
    `);
  }
}
