import { MigrationInterface, QueryRunner } from "typeorm";

export class AddCompetitionLifecycle1710000002000
  implements MigrationInterface
{
  name = "AddCompetitionLifecycle1710000002000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      DROP CONSTRAINT "ck_live_arena_battles_status"
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      ADD CONSTRAINT "ck_live_arena_battles_status"
      CHECK ("status" IN (
        'OPEN', 'ACCEPTED', 'READY', 'LIVE', 'SUBMISSION',
        'READY_FOR_JUDGING', 'COMPLETED', 'CANCELLED'
      ))
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."live_sessions"
        ADD COLUMN "competition_phase" varchar(24) NOT NULL
          DEFAULT 'WAITING_FOR_READY',
        ADD COLUMN "creator_ready_at" timestamptz,
        ADD COLUMN "opponent_ready_at" timestamptz,
        ADD COLUMN "competition_duration_minutes" smallint,
        ADD COLUMN "submission_duration_minutes" smallint,
        ADD COLUMN "competition_started_at" timestamptz,
        ADD COLUMN "competition_ends_at" timestamptz,
        ADD COLUMN "submission_started_at" timestamptz,
        ADD COLUMN "submission_deadline_at" timestamptz,
        ADD CONSTRAINT "ck_live_sessions_competition_phase"
          CHECK ("competition_phase" IN (
            'WAITING_FOR_READY', 'COMPETITION', 'SUBMISSION',
            'READY_FOR_JUDGING'
          )),
        ADD CONSTRAINT "ck_live_sessions_competition_duration"
          CHECK (
            "competition_duration_minutes" IS NULL OR
            "competition_duration_minutes" BETWEEN 1 AND 30
          ),
        ADD CONSTRAINT "ck_live_sessions_submission_duration"
          CHECK (
            "submission_duration_minutes" IS NULL OR
            "submission_duration_minutes" BETWEEN 1 AND 60
          )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "live_arena"."battles"
      SET "status" = 'LIVE'
      WHERE "status" IN ('SUBMISSION', 'READY_FOR_JUDGING')
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      DROP CONSTRAINT "ck_live_arena_battles_status"
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      ADD CONSTRAINT "ck_live_arena_battles_status"
      CHECK ("status" IN (
        'OPEN', 'ACCEPTED', 'READY', 'LIVE', 'COMPLETED', 'CANCELLED'
      ))
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."live_sessions"
        DROP CONSTRAINT "ck_live_sessions_submission_duration",
        DROP CONSTRAINT "ck_live_sessions_competition_duration",
        DROP CONSTRAINT "ck_live_sessions_competition_phase",
        DROP COLUMN "submission_deadline_at",
        DROP COLUMN "submission_started_at",
        DROP COLUMN "competition_ends_at",
        DROP COLUMN "competition_started_at",
        DROP COLUMN "submission_duration_minutes",
        DROP COLUMN "competition_duration_minutes",
        DROP COLUMN "opponent_ready_at",
        DROP COLUMN "creator_ready_at",
        DROP COLUMN "competition_phase"
    `);
  }
}
