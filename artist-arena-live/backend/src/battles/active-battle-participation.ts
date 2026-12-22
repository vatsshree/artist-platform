import { ConflictException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { LIVE_ARENA_SCHEMA } from "../database/database.constants";
import { BattleParticipantStatus, BattleStatus } from "./enums/battle.enums";

export async function lockArtistActiveBattleSlots(
  manager: EntityManager,
  artistIds: string[],
): Promise<void> {
  const lockKeys = [...new Set(artistIds)].sort();
  for (const artistId of lockKeys) {
    await manager.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [`live_arena.active_battle:${artistId}`],
    );
  }
}

export async function assertNoOtherActiveBattle(
  manager: EntityManager,
  artistId: string,
  exceptBattleId?: string,
): Promise<void> {
  const activeStatuses = [
    BattleStatus.OPEN,
    BattleStatus.ACCEPTED,
    BattleStatus.READY,
    BattleStatus.LIVE,
    BattleStatus.SUBMISSION,
    BattleStatus.READY_FOR_JUDGING,
    BattleStatus.AUDIENCE_VOTING,
  ];
  const statusParameters = activeStatuses.map(
    (_status, index) => `$${index + 3}`,
  );
  const battleExclusion = exceptBattleId
    ? `AND battle."id" <> $${activeStatuses.length + 3}`
    : "";
  const parameters: string[] = [
    artistId,
    BattleParticipantStatus.JOINED,
    ...activeStatuses,
  ];
  if (exceptBattleId) {
    parameters.push(exceptBattleId);
  }

  const activeBattles = await manager.query<{ id: string }[]>(
    `SELECT battle."id"
     FROM "${LIVE_ARENA_SCHEMA}"."battle_participants" participant
     INNER JOIN "${LIVE_ARENA_SCHEMA}"."battles" battle
       ON battle."id" = participant."battle_id"
     WHERE participant."user_id" = $1
       AND participant."status" = $2
       AND battle."status" IN (${statusParameters.join(", ")})
       ${battleExclusion}
     LIMIT 1`,
    parameters,
  );
  if (activeBattles.length > 0) {
    throw new ConflictException(
      "You are already participating in an active battle and cannot join another one",
    );
  }
}
