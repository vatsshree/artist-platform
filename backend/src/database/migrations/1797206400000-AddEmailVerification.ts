import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEmailVerification1797206400000
  implements MigrationInterface
{
  name = 'AddEmailVerification1797206400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "email_verified" boolean
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "email_otp_hash" varchar(64),
      ADD COLUMN IF NOT EXISTS "email_otp_expires_at" timestamptz,
      ADD COLUMN IF NOT EXISTS "email_otp_attempts" integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS "email_otp_last_sent_at" timestamptz
    `);
    await queryRunner.query(`
      UPDATE "users"
      SET "email_verified" = false
      WHERE "email_verified" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD CONSTRAINT "ck_users_email_otp_attempts_nonnegative"
      CHECK ("email_otp_attempts" >= 0)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      DROP CONSTRAINT "ck_users_email_otp_attempts_nonnegative",
      DROP COLUMN "email_otp_last_sent_at",
      DROP COLUMN "email_otp_attempts",
      DROP COLUMN "email_otp_expires_at",
      DROP COLUMN "email_otp_hash",
      DROP COLUMN "email_verified"
    `);
  }
}
