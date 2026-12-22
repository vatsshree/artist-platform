import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateLiveArenaBattles1710000000000
  implements MigrationInterface
{
  name = "CreateLiveArenaBattles1710000000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE SCHEMA IF NOT EXISTS "live_arena"');
    await queryRunner.query(`
      CREATE TABLE "live_arena"."battles" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "creator_user_id" uuid NOT NULL,
        "title" varchar(120) NOT NULL,
        "description" text,
        "category" varchar(32) NOT NULL,
        "duration_minutes" smallint NOT NULL,
        "competition_format" varchar(32) NOT NULL,
        "entry_requirements" text,
        "status" varchar(24) NOT NULL DEFAULT 'OPEN',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_live_arena_battles" PRIMARY KEY ("id"),
        CONSTRAINT "fk_live_arena_battles_creator"
          FOREIGN KEY ("creator_user_id") REFERENCES "public"."users"("id")
          ON DELETE RESTRICT,
        CONSTRAINT "ck_live_arena_battles_category"
          CHECK ("category" IN ('HAND_DRAWN', 'DIGITAL_ART')),
        CONSTRAINT "ck_live_arena_battles_duration"
          CHECK ("duration_minutes" IN (15, 30, 60)),
        CONSTRAINT "ck_live_arena_battles_format"
          CHECK ("competition_format" IN ('CAMERA', 'SCREEN_SHARE')),
        CONSTRAINT "ck_live_arena_battles_status"
          CHECK ("status" IN ('OPEN', 'ACCEPTED', 'READY', 'LIVE', 'COMPLETED', 'CANCELLED'))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_battles_status_category_created_at"
      ON "live_arena"."battles" ("status", "category", "created_at" DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_battles_creator_user_id"
      ON "live_arena"."battles" ("creator_user_id")
    `);
    await queryRunner.query(`
      CREATE TABLE "live_arena"."battle_participants" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "battle_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "role" varchar(16) NOT NULL,
        "status" varchar(16) NOT NULL,
        "joined_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_live_arena_battle_participants" PRIMARY KEY ("id"),
        CONSTRAINT "fk_live_arena_participants_battle"
          FOREIGN KEY ("battle_id") REFERENCES "live_arena"."battles"("id")
          ON DELETE CASCADE,
        CONSTRAINT "fk_live_arena_participants_user"
          FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
          ON DELETE RESTRICT,
        CONSTRAINT "uq_battle_participants_battle_user"
          UNIQUE ("battle_id", "user_id"),
        CONSTRAINT "ck_live_arena_participants_role"
          CHECK ("role" IN ('CREATOR', 'OPPONENT')),
        CONSTRAINT "ck_live_arena_participants_status"
          CHECK ("status" IN ('JOINED', 'WITHDRAWN'))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_battle_participants_user_status"
      ON "live_arena"."battle_participants" ("user_id", "status")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_battle_participants_active_opponent"
      ON "live_arena"."battle_participants" ("battle_id")
      WHERE "role" = 'OPPONENT' AND "status" = 'JOINED'
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TABLE IF EXISTS "live_arena"."battle_participants"',
    );
    await queryRunner.query('DROP TABLE IF EXISTS "live_arena"."battles"');
  }
}
