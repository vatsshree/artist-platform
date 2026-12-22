import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateLiveSessions1710000001000 implements MigrationInterface {
  name = "CreateLiveSessions1710000001000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "live_arena"."live_sessions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "battle_id" uuid NOT NULL,
        "room_name" varchar(128) NOT NULL,
        "status" varchar(16) NOT NULL DEFAULT 'STARTING',
        "started_at" timestamptz,
        "ended_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_live_sessions" PRIMARY KEY ("id"),
        CONSTRAINT "uq_live_sessions_room_name" UNIQUE ("room_name"),
        CONSTRAINT "fk_live_sessions_battle"
          FOREIGN KEY ("battle_id") REFERENCES "live_arena"."battles"("id")
          ON DELETE CASCADE,
        CONSTRAINT "ck_live_sessions_status"
          CHECK ("status" IN ('STARTING', 'LIVE', 'ENDING', 'ENDED', 'FAILED'))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_live_sessions_battle_created_at"
      ON "live_arena"."live_sessions" ("battle_id", "created_at" DESC)
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_live_sessions_one_active_per_battle"
      ON "live_arena"."live_sessions" ("battle_id")
      WHERE "status" IN ('STARTING', 'LIVE', 'ENDING')
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TABLE IF EXISTS "live_arena"."live_sessions"',
    );
  }
}
