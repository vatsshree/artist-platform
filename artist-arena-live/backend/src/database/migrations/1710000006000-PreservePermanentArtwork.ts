import { MigrationInterface, QueryRunner } from "typeorm";

export class PreservePermanentArtwork1710000006000
  implements MigrationInterface
{
  name = "PreservePermanentArtwork1710000006000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "live_arena"."artwork_submissions"
        ADD COLUMN "permanent_storage_path" text,
        ADD COLUMN "temporary_deleted_at" timestamptz
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_artwork_submissions_permanent_storage_path"
      ON "live_arena"."artwork_submissions" ("permanent_storage_path")
      WHERE "permanent_storage_path" IS NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "live_arena"."uq_artwork_submissions_permanent_storage_path"
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."artwork_submissions"
        DROP COLUMN IF EXISTS "temporary_deleted_at",
        DROP COLUMN IF EXISTS "permanent_storage_path"
    `);
  }
}
