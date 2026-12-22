import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateAiJudgingResults1710000005000
  implements MigrationInterface
{
  name = "CreateAiJudgingResults1710000005000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "live_arena"."ai_judging_results" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "battle_id" uuid NOT NULL,
        "status" varchar(16) NOT NULL,
        "attempt_count" integer NOT NULL DEFAULT 0,
        "attempt_started_at" timestamptz,
        "failure_reason" text,
        "evaluation_result" jsonb,
        "evaluated_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_ai_judging_results" PRIMARY KEY ("id"),
        CONSTRAINT "uq_ai_judging_results_battle" UNIQUE ("battle_id"),
        CONSTRAINT "fk_ai_judging_results_battle"
          FOREIGN KEY ("battle_id") REFERENCES "live_arena"."battles"("id")
          ON DELETE CASCADE,
        CONSTRAINT "ck_ai_judging_results_status"
          CHECK ("status" IN ('PROCESSING', 'FAILED', 'SUCCEEDED')),
        CONSTRAINT "ck_ai_judging_results_attempt_count"
          CHECK ("attempt_count" >= 0),
        CONSTRAINT "ck_ai_judging_results_succeeded_has_result"
          CHECK (
            "status" <> 'SUCCEEDED' OR
            ("evaluation_result" IS NOT NULL AND "evaluated_at" IS NOT NULL)
          )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_ai_judging_results_processing"
      ON "live_arena"."ai_judging_results" ("updated_at")
      WHERE "status" = 'PROCESSING'
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS "live_arena"."ai_judging_results"
    `);
  }
}
