"use strict";

const path = require("node:path");
const backendEnv = require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});
const { Client } = require("pg");

const BATTLE_LIMIT = 5;
const REQUIRED_DIRECT_CHILD_TABLES = [
  "ai_judging_results",
  "artwork_submissions",
  "battle_participants",
  "live_sessions",
];
const OPTIONAL_DIRECT_CHILD_TABLES = [
  "audience_vote_simulations",
  "audience_voting_sessions",
  "audience_votes",
];
const DIRECT_CHILD_TABLES = [
  ...REQUIRED_DIRECT_CHILD_TABLES,
  ...OPTIONAL_DIRECT_CHILD_TABLES,
];
const EXPECTED_DIRECT_CHILD_TABLES = new Set(
  REQUIRED_DIRECT_CHILD_TABLES.map((table) => `live_arena.${table}`),
);
const ACTIVE_STATUSES = new Set([
  "OPEN",
  "ACCEPTED",
  "READY",
  "LIVE",
  "SUBMISSION",
  "READY_FOR_JUDGING",
  "AUDIENCE_VOTING",
]);

function parseArguments(args) {
  const unknown = args.filter((arg) => arg !== "--apply" && arg !== "--help");
  if (unknown.length) {
    throw new Error(`Unknown option: ${unknown[0]}`);
  }
  return {
    apply: args.includes("--apply"),
    help: args.includes("--help"),
  };
}

async function getRelatedForeignKeys(client) {
  const result = await client.query(`
    WITH RECURSIVE related_fks AS (
      SELECT
        constraint_row.conrelid AS child_oid,
        constraint_row.confrelid AS parent_oid,
        constraint_row.conname,
        constraint_row.confdeltype,
        ARRAY[constraint_row.confrelid, constraint_row.conrelid]::oid[] AS path,
        1 AS depth
      FROM pg_constraint AS constraint_row
      WHERE constraint_row.contype = 'f'
        AND constraint_row.confrelid = 'live_arena.battles'::regclass

      UNION ALL

      SELECT
        constraint_row.conrelid,
        constraint_row.confrelid,
        constraint_row.conname,
        constraint_row.confdeltype,
        related_fks.path || constraint_row.conrelid,
        related_fks.depth + 1
      FROM pg_constraint AS constraint_row
      INNER JOIN related_fks
        ON constraint_row.confrelid = related_fks.child_oid
      WHERE constraint_row.contype = 'f'
        AND constraint_row.conrelid <> ALL(related_fks.path)
        AND related_fks.depth < 8
    )
    SELECT DISTINCT
      child_oid::regclass::text AS child_table,
      parent_oid::regclass::text AS parent_table,
      conname AS constraint_name,
      CASE confdeltype
        WHEN 'a' THEN 'NO ACTION'
        WHEN 'r' THEN 'RESTRICT'
        WHEN 'c' THEN 'CASCADE'
        WHEN 'n' THEN 'SET NULL'
        WHEN 'd' THEN 'SET DEFAULT'
      END AS on_delete,
      depth
    FROM related_fks
    ORDER BY depth, child_table
  `);
  return result.rows;
}

async function getRelatedCounts(client, battleIds, directChildTables) {
  const counts = {};
  for (const table of directChildTables) {
    const result = await client.query(
      `SELECT count(*)::int AS count
       FROM "live_arena"."${table}"
       WHERE "battle_id" = ANY($1::uuid[])`,
      [battleIds],
    );
    counts[table] = result.rows[0].count;
  }
  return counts;
}

function printPreview(battles, relatedCounts, foreignKeys, apply) {
  console.log(
    `${apply ? "APPLY" : "DRY RUN"}: target is the ${BATTLE_LIMIT} oldest non-completed battles by created_at.`,
  );
  console.log("COMPLETED battles are excluded to preserve battle history.");
  console.log("Other statuses remain eligible, including active battles.");
  console.log(
    "PostgreSQL deletion cascades do not remove Supabase Storage objects or stop LiveKit rooms.",
  );

  if (!battles.length) {
    console.log("No battles matched.");
    return;
  }

  for (const battle of battles) {
    console.log(
      `${battle.id} | ${battle.status} | ${battle.created_at.toISOString()} | ${battle.title}`,
    );
  }
  console.log(`Active battles in selection: ${battles.filter((battle) => ACTIVE_STATUSES.has(battle.status)).length}`);
  console.log(`Related database rows: ${JSON.stringify(relatedCounts)}`);
  console.log(
    `Foreign-key cascade paths: ${foreignKeys
      .map((foreignKey) => `${foreignKey.parent_table} -> ${foreignKey.child_table}`)
      .join(", ")}`,
  );
  if (!apply) {
    console.log("No rows were deleted. Re-run with --apply only after reviewing this list.");
  }
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    console.log(
      "Usage: npm run db:cleanup-oldest-battles [-- --apply]\n" +
        "Defaults to a read-only preview of the 5 oldest non-completed battles. --apply deletes them and PostgreSQL-cascaded rows.",
    );
    return;
  }
  const databaseUrl = backendEnv.parsed?.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured in backend/.env");
  }

  const client = new Client({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 10000,
  });
  await client.connect();

  try {
    await client.query(
      options.apply ? "BEGIN" : "BEGIN TRANSACTION READ ONLY",
    );

    const foreignKeys = await getRelatedForeignKeys(client);
    const directChildren = new Set(
      foreignKeys
        .filter((foreignKey) => foreignKey.depth === 1)
        .map((foreignKey) => foreignKey.child_table),
    );
    const missingChildren = [...EXPECTED_DIRECT_CHILD_TABLES].filter(
      (table) => !directChildren.has(table),
    );
    if (missingChildren.length) {
      throw new Error(
        `Expected battle-related tables were not found; refusing cleanup: ${missingChildren.join(", ")}`,
      );
    }

    const nonCascadePaths = foreignKeys.filter(
      (foreignKey) => foreignKey.on_delete !== "CASCADE",
    );
    if (nonCascadePaths.length) {
      throw new Error(
        `Non-cascading battle references found; refusing cleanup: ${nonCascadePaths
          .map(
            (foreignKey) =>
              `${foreignKey.parent_table} -> ${foreignKey.child_table} (${foreignKey.on_delete})`,
          )
          .join(", ")}`,
      );
    }

    const availableDirectChildTables = DIRECT_CHILD_TABLES.filter((table) =>
      directChildren.has(`live_arena.${table}`),
    );
    const selection = await client.query(
      `SELECT "id", "title", "status", "created_at"
       FROM "live_arena"."battles"
       WHERE "status" <> 'COMPLETED'
       ORDER BY "created_at" ASC, "id" ASC
       LIMIT $1${options.apply ? " FOR UPDATE" : ""}`,
      [BATTLE_LIMIT],
    );
    const battles = selection.rows;
    const battleIds = battles.map((battle) => battle.id);
    const relatedCounts = battleIds.length
      ? await getRelatedCounts(client, battleIds, availableDirectChildTables)
      : Object.fromEntries(DIRECT_CHILD_TABLES.map((table) => [table, 0]));

    if (options.apply && battleIds.length) {
      const deleted = await client.query(
        `DELETE FROM "live_arena"."battles"
         WHERE "id" = ANY($1::uuid[])
         RETURNING "id"`,
        [battleIds],
      );
      if (deleted.rowCount !== battleIds.length) {
        throw new Error(
          `Deleted ${deleted.rowCount} battles, expected ${battleIds.length}; rolling back.`,
        );
      }

      const remainingCounts = await getRelatedCounts(
        client,
        battleIds,
        availableDirectChildTables,
      );
      const remaining = Object.entries(remainingCounts).filter(
        ([, count]) => count !== 0,
      );
      if (remaining.length) {
        throw new Error(
          `Related rows remain after cascade; rolling back: ${JSON.stringify(remaining)}`,
        );
      }
    }

    printPreview(battles, relatedCounts, foreignKeys, options.apply);
    await client.query(options.apply ? "COMMIT" : "ROLLBACK");
    if (options.apply && battleIds.length) {
      console.log(
        `Committed deletion of ${battleIds.length} battles and their cascaded database rows.`,
      );
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`Cleanup stopped: ${error.message}`);
  process.exitCode = 1;
});
