import { EntityManager } from "typeorm";
import { assertNoOtherActiveBattle } from "./active-battle-participation";
import { BattleStatus } from "./enums/battle.enums";

describe("assertNoOtherActiveBattle query parameters", () => {
  function createManager() {
    const manager = {
      query: jest.fn().mockResolvedValue([]),
    };
    return {
      manager,
      entityManager: manager as unknown as EntityManager,
    };
  }

  function assertQueryParameterCount(
    query: string,
    parameters: unknown[],
  ): void {
    const referencedIndexes = [...query.matchAll(/\$(\d+)/g)].map((match) =>
      Number(match[1]),
    );
    expect(Math.max(...referencedIndexes)).toBe(parameters.length);
  }

  it("uses exactly the supplied parameters when creating a battle", async () => {
    const { manager, entityManager } = createManager();

    await assertNoOtherActiveBattle(entityManager, "artist-id");

    const [query, parameters] = manager.query.mock.calls[0];
    assertQueryParameterCount(query, parameters);
    expect(query).toContain(
      `battle."status" IN ($3, $4, $5, $6, $7, $8, $9)`,
    );
    expect(parameters).toHaveLength(9);
    expect(parameters.slice(2)).toEqual([
      BattleStatus.OPEN,
      BattleStatus.ACCEPTED,
      BattleStatus.READY,
      BattleStatus.LIVE,
      BattleStatus.SUBMISSION,
      BattleStatus.READY_FOR_JUDGING,
      BattleStatus.AUDIENCE_VOTING,
    ]);
  });

  it("uses the next parameter for the accepted battle exclusion", async () => {
    const { manager, entityManager } = createManager();

    await assertNoOtherActiveBattle(entityManager, "artist-id", "current-battle");

    const [query, parameters] = manager.query.mock.calls[0];
    assertQueryParameterCount(query, parameters);
    expect(query).toContain('battle."id" <> $10');
    expect(parameters).toHaveLength(10);
    expect(parameters[9]).toBe("current-battle");
  });
});
