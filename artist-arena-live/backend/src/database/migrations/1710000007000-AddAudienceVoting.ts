import { MigrationInterface, QueryRunner } from "typeorm";

export class AddAudienceVoting1710000007000 implements MigrationInterface {
  name = "AddAudienceVoting1710000007000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      DROP CONSTRAINT IF EXISTS "ck_live_arena_battles_status"
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      ADD CONSTRAINT "ck_live_arena_battles_status"
      CHECK ("status" IN (
        'OPEN', 'ACCEPTED', 'READY', 'LIVE', 'SUBMISSION',
        'READY_FOR_JUDGING', 'AUDIENCE_VOTING', 'COMPLETED', 'CANCELLED'
      ))
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."live_sessions"
      DROP CONSTRAINT IF EXISTS "ck_live_sessions_competition_phase"
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."live_sessions"
      ADD CONSTRAINT "ck_live_sessions_competition_phase"
      CHECK ("competition_phase" IN (
        'WAITING_FOR_READY', 'COMPETITION', 'SUBMISSION',
        'READY_FOR_JUDGING', 'AUDIENCE_VOTING', 'COMPLETED'
      ))
    `);
    await queryRunner.query(`
      CREATE TABLE "live_arena"."audience_voting_sessions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "battle_id" uuid NOT NULL UNIQUE
          REFERENCES "live_arena"."battles"("id") ON DELETE CASCADE,
        "artist_a_id" uuid NOT NULL REFERENCES "public"."users"("id"),
        "artist_b_id" uuid NOT NULL REFERENCES "public"."users"("id"),
        "status" varchar(16) NOT NULL DEFAULT 'PENDING'
          CHECK ("status" IN ('PENDING', 'OPEN', 'CLOSED', 'NOT_HELD')),
        "connected_spectators_at_start" integer NOT NULL DEFAULT 0
          CHECK ("connected_spectators_at_start" >= 0),
        "opened_at" timestamptz,
        "deadline_at" timestamptz,
        "closed_at" timestamptz,
        "artist_a_votes" integer NOT NULL DEFAULT 0 CHECK ("artist_a_votes" >= 0),
        "artist_b_votes" integer NOT NULL DEFAULT 0 CHECK ("artist_b_votes" >= 0),
        "artist_a_percentage" numeric(5, 2) NOT NULL DEFAULT 0
          CHECK ("artist_a_percentage" BETWEEN 0 AND 100),
        "artist_b_percentage" numeric(5, 2) NOT NULL DEFAULT 0
          CHECK ("artist_b_percentage" BETWEEN 0 AND 100),
        "total_valid_votes" integer NOT NULL DEFAULT 0 CHECK ("total_valid_votes" >= 0),
        "outcome" varchar(24)
          CHECK ("outcome" IS NULL OR "outcome" IN (
            'ARTIST_A_WINS', 'ARTIST_B_WINS', 'TIE', 'INSUFFICIENT_VOTES', 'NOT_HELD'
          )),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CHECK ("artist_a_id" <> "artist_b_id"),
        CHECK ("total_valid_votes" = "artist_a_votes" + "artist_b_votes"),
        CHECK (
          ("status" = 'PENDING' AND "outcome" IS NULL AND "deadline_at" IS NULL) OR
          ("status" = 'OPEN' AND "outcome" IS NULL AND "opened_at" IS NOT NULL AND "deadline_at" IS NOT NULL) OR
          ("status" = 'CLOSED' AND "outcome" IN (
            'ARTIST_A_WINS', 'ARTIST_B_WINS', 'TIE', 'INSUFFICIENT_VOTES'
          ) AND "closed_at" IS NOT NULL) OR
          ("status" = 'NOT_HELD' AND "outcome" = 'NOT_HELD' AND "closed_at" IS NOT NULL)
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_audience_voting_sessions_pending"
      ON "live_arena"."audience_voting_sessions" ("created_at")
      WHERE "status" = 'PENDING'
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_audience_voting_sessions_open_deadline"
      ON "live_arena"."audience_voting_sessions" ("deadline_at")
      WHERE "status" = 'OPEN'
    `);
    await queryRunner.query(`
      CREATE TABLE "live_arena"."audience_vote_simulations" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "battle_id" uuid NOT NULL REFERENCES "live_arena"."battles"("id") ON DELETE CASCADE,
        "scenario" varchar(24) NOT NULL CHECK ("scenario" IN (
          'ARTIST_A_WINS', 'ARTIST_B_WINS', 'TIE', 'INSUFFICIENT_VOTES', 'NOT_HELD'
        )),
        "artist_a_votes" integer NOT NULL CHECK ("artist_a_votes" >= 0),
        "artist_b_votes" integer NOT NULL CHECK ("artist_b_votes" >= 0),
        "total_valid_votes" integer NOT NULL CHECK (
          "total_valid_votes" = "artist_a_votes" + "artist_b_votes"
        ),
        "outcome" varchar(24) NOT NULL CHECK ("outcome" IN (
          'ARTIST_A_WINS', 'ARTIST_B_WINS', 'TIE', 'INSUFFICIENT_VOTES', 'NOT_HELD'
        )),
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_audience_vote_simulations_battle_created"
      ON "live_arena"."audience_vote_simulations" ("battle_id", "created_at")
    `);
    await queryRunner.query(`
      CREATE TABLE "live_arena"."audience_votes" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "battle_id" uuid NOT NULL REFERENCES "live_arena"."battles"("id") ON DELETE CASCADE,
        "spectator_id" uuid REFERENCES "public"."users"("id") ON DELETE CASCADE,
        "artist_id" uuid NOT NULL REFERENCES "public"."users"("id"),
        "is_simulated" boolean NOT NULL DEFAULT false,
        "simulation_run_id" uuid REFERENCES "live_arena"."audience_vote_simulations"("id") ON DELETE CASCADE,
        "simulated_voter_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CHECK (
          ("is_simulated" = false AND "spectator_id" IS NOT NULL AND "simulation_run_id" IS NULL AND "simulated_voter_id" IS NULL) OR
          ("is_simulated" = true AND "spectator_id" IS NULL AND "simulation_run_id" IS NOT NULL AND "simulated_voter_id" IS NOT NULL)
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_audience_votes_battle_spectator"
      ON "live_arena"."audience_votes" ("battle_id", "spectator_id")
      WHERE "is_simulated" = false
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_audience_votes_simulation_voter"
      ON "live_arena"."audience_votes" ("simulation_run_id", "simulated_voter_id")
      WHERE "is_simulated" = true
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "live_arena"."audience_votes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "live_arena"."audience_vote_simulations"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "live_arena"."audience_voting_sessions"`);
    await queryRunner.query(`
      UPDATE "live_arena"."battles"
      SET "status" = 'READY_FOR_JUDGING'
      WHERE "status" = 'AUDIENCE_VOTING'
    `);
    await queryRunner.query(`
      UPDATE "live_arena"."live_sessions"
      SET "competition_phase" = 'READY_FOR_JUDGING'
      WHERE "competition_phase" IN ('AUDIENCE_VOTING', 'COMPLETED')
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      DROP CONSTRAINT IF EXISTS "ck_live_arena_battles_status"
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
      DROP CONSTRAINT IF EXISTS "ck_live_sessions_competition_phase"
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."live_sessions"
      ADD CONSTRAINT "ck_live_sessions_competition_phase"
      CHECK ("competition_phase" IN (
        'WAITING_FOR_READY', 'COMPETITION', 'SUBMISSION', 'READY_FOR_JUDGING'
      ))
    `);
  }
}
