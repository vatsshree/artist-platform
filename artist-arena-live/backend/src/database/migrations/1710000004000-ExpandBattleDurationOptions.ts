import { MigrationInterface, QueryRunner } from "typeorm";

export class ExpandBattleDurationOptions1710000004000
  implements MigrationInterface
{
  name = "ExpandBattleDurationOptions1710000004000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      DROP CONSTRAINT "ck_live_arena_battles_duration"
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      ADD CONSTRAINT "ck_live_arena_battles_duration"
      CHECK ("duration_minutes" IN (5, 10, 15, 20, 25, 30, 60))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [result] = await queryRunner.query(`
      SELECT count(*)::int AS count
      FROM "live_arena"."battles"
      WHERE "duration_minutes" IN (5, 10, 20, 25)
    `);
    if (Number(result.count) > 0) {
      throw new Error(
        "Cannot revert battle duration options while battles use 5, 10, 20, or 25 minutes",
      );
    }

    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      DROP CONSTRAINT "ck_live_arena_battles_duration"
    `);
    await queryRunner.query(`
      ALTER TABLE "live_arena"."battles"
      ADD CONSTRAINT "ck_live_arena_battles_duration"
      CHECK ("duration_minutes" IN (15, 30, 60))
    `);
  }
}
