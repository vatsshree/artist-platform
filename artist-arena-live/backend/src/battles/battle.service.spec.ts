import { ConflictException, ForbiddenException } from "@nestjs/common";
import { DataSource, EntityManager, QueryRunner } from "typeorm";
import { ConfigService } from "@nestjs/config";
import { BattlesService } from "./battle.service";
import { BattleParticipantEntity } from "./entities/battle-participant.entity";
import { BattleEntity } from "./entities/battle.entity";
import { CreateBattleDto } from "./dto/create-battle.dto";
import {
  BattleCategory,
  BattleParticipantRole,
  BattleParticipantStatus,
  BattleStatus,
  BattleTopicMode,
  CompetitionFormat,
} from "./enums/battle.enums";
import { CreateLiveArenaBattles1710000000000 } from "../database/migrations/1710000000000-CreateLiveArenaBattles";
import { getLiveArenaDatabaseOptions } from "../database/database.options";
import { LiveSessionEntity } from "../livekit/entities/live-session.entity";
import { LiveSessionStatus } from "../livekit/live-session.enums";
import { CreateLiveSessions1710000001000 } from "../database/migrations/1710000001000-CreateLiveSessions";
import { AddCompetitionLifecycle1710000002000 } from "../database/migrations/1710000002000-AddCompetitionLifecycle";
import { ExpandBattleDurationOptions1710000004000 } from "../database/migrations/1710000004000-ExpandBattleDurationOptions";

const creatorId = "7e8f6101-a998-4b54-a162-f0dca62403e0";
const opponentId = "96418ee2-180a-4a56-9cf9-27c32b9dc508";
const anotherArtistId = "82db4ec2-d87d-4c5a-9ab2-3df0ad1a580b";
const battleId = "86a59fc7-3df0-44d0-bf6d-02f479bcfa00";

function createHarness(initialStatus = BattleStatus.OPEN) {
  const battle = Object.assign(new BattleEntity(), {
    id: battleId,
    creatorUserId: creatorId,
    title: "Test battle",
    category: BattleCategory.HAND_DRAWN,
    durationMinutes: 15,
    competitionFormat: CompetitionFormat.CAMERA,
    status: initialStatus,
    createdAt: new Date("2026-01-01T00:00:00Z"),
  });
  const battles = {
    create: jest.fn((values: Partial<BattleEntity>) =>
      Object.assign(new BattleEntity(), values),
    ),
    save: jest.fn(async (entity: BattleEntity) => {
      if (!entity.id) {
        entity.id = battleId;
      }
      return entity;
    }),
    findOne: jest.fn(async () => battle),
    find: jest.fn().mockResolvedValue([]),
  };
  const participants = {
    create: jest.fn((values: Partial<BattleParticipantEntity>) =>
      Object.assign(new BattleParticipantEntity(), values),
    ),
    save: jest.fn(async (entity: BattleParticipantEntity) => entity),
    findOne: jest.fn(
      async (_options: unknown): Promise<BattleParticipantEntity | null> => null,
    ),
    find: jest.fn().mockResolvedValue([]),
  };
  const sessions = {
    findOne: jest.fn(
      async (_options: unknown): Promise<LiveSessionEntity | null> => null,
    ),
  };
  const manager = {
    getRepository: jest.fn((entity: unknown) =>
      entity === BattleEntity
        ? battles
        : entity === LiveSessionEntity
          ? sessions
          : participants,
    ),
    query: jest.fn().mockResolvedValue([]),
  };
  const dataSource = {
    query: jest.fn().mockResolvedValue([]),
    transaction: jest.fn(
      <T>(work: (transactionManager: EntityManager) => Promise<T>) =>
        work(manager as unknown as EntityManager),
    ),
    getRepository: jest.fn((entity: unknown) =>
      entity === BattleEntity ? battles : participants,
    ),
  };
  const config = { get: jest.fn().mockReturnValue(undefined) };
  const service = new BattlesService(
    dataSource as unknown as DataSource,
    config as unknown as ConfigService,
  );

  return { service, battle, battles, participants, sessions, dataSource, manager };
}

describe("BattlesService", () => {
  it("creates an OPEN battle and records its creator as a participant", async () => {
    const { service, battles, participants } = createHarness();
    const dto: CreateBattleDto = {
      title: "Test battle",
      category: BattleCategory.HAND_DRAWN,
      durationMinutes: 15,
      competitionFormat: CompetitionFormat.CAMERA,
    };

    const result = await service.create(creatorId, dto);

    expect(result.status).toBe(BattleStatus.OPEN);
    expect(battles.create).toHaveBeenCalledWith(
      expect.objectContaining({ creatorUserId: creatorId, status: BattleStatus.OPEN }),
    );
    expect(participants.save).toHaveBeenCalledWith(
      expect.objectContaining({
        battleId,
        userId: creatorId,
        role: BattleParticipantRole.CREATOR,
        status: BattleParticipantStatus.JOINED,
      }),
    );
  });

  it("chooses a random saved description once when creating a battle", async () => {
    const { service, battles, manager } = createHarness();
    const topic = "Draw a city after rain";
    manager.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes("ORDER BY random()") ? [{ description: topic }] : [],
      ),
    );

    await service.create(creatorId, {
      title: "Rainy streets",
      topicMode: BattleTopicMode.RANDOM,
      category: BattleCategory.HAND_DRAWN,
      durationMinutes: 15,
      competitionFormat: CompetitionFormat.CAMERA,
    });

    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining("ORDER BY random()"),
    );
    expect(battles.create).toHaveBeenCalledWith(
      expect.objectContaining({ description: topic }),
    );
  });

  it("rejects a selected description that is not stored as a previous battle topic", async () => {
    const { service, manager, battles } = createHarness();
    manager.query.mockResolvedValue([]);

    await expect(
      service.create(creatorId, {
        title: "Selected topic",
        topicMode: BattleTopicMode.EXISTING,
        existingTopic: "Not stored",
        category: BattleCategory.HAND_DRAWN,
        durationMinutes: 15,
        competitionFormat: CompetitionFormat.CAMERA,
      }),
    ).rejects.toThrow("The selected topic is not in the saved battle descriptions");
    expect(battles.save).not.toHaveBeenCalled();
  });

  it("prevents an artist with an active battle from creating another one", async () => {
    const { service, manager, battles, participants } = createHarness();
    manager.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('INNER JOIN "live_arena"."battles"')
          ? [{ id: "another-active-battle" }]
          : [],
      ),
    );

    await expect(
      service.create(creatorId, {
        title: "Second battle",
        category: BattleCategory.HAND_DRAWN,
        durationMinutes: 15,
        competitionFormat: CompetitionFormat.CAMERA,
      }),
    ).rejects.toThrow("already participating in an active battle");
    expect(battles.save).not.toHaveBeenCalled();
    expect(participants.save).not.toHaveBeenCalled();
  });

  it("enforces the configured 30-minute maximum at battle creation", async () => {
    const config = { get: jest.fn().mockReturnValue("15") };
    const service = new BattlesService(
      createHarness().dataSource as unknown as DataSource,
      config as unknown as ConfigService,
    );

    await expect(
      service.create(creatorId, {
        title: "Too long",
        category: BattleCategory.HAND_DRAWN,
        durationMinutes: 30,
        competitionFormat: CompetitionFormat.CAMERA,
      }),
    ).rejects.toThrow("Battle duration cannot exceed 15 minutes");
  });

  it("prevents the creator from accepting their own battle", async () => {
    const { service, battles, participants } = createHarness();

    await expect(service.accept(battleId, creatorId)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(battles.findOne).toHaveBeenCalledWith({
      where: { id: battleId },
      lock: { mode: "pessimistic_write" },
    });
    expect(participants.save).not.toHaveBeenCalled();
  });

  it("includes each participant username from public.users without changing role or status", async () => {
    const { service, dataSource } = createHarness();
    const participant = {
      id: "c04f0390-0ca5-4db4-b11e-dd2cbf3433da",
      battleId,
      userId: opponentId,
      username: "canvas_queen",
      role: BattleParticipantRole.OPPONENT,
      status: BattleParticipantStatus.WITHDRAWN,
      joinedAt: new Date("2026-01-02T00:00:00Z"),
    };
    dataSource.query.mockResolvedValue([participant]);

    const result = await service.findOne(battleId);

    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('INNER JOIN "public"."users"'),
      [battleId],
    );
    expect(result.participants).toEqual([participant]);
  });

  it("accepts only once and rejects a later attempt", async () => {
    const { service, battle, battles, participants } = createHarness();

    await expect(service.accept(battleId, opponentId)).resolves.toMatchObject({
      status: BattleStatus.ACCEPTED,
    });
    await expect(service.accept(battleId, anotherArtistId)).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(battle.status).toBe(BattleStatus.ACCEPTED);
    expect(participants.save).toHaveBeenCalledTimes(1);
    expect(battles.save).toHaveBeenCalledTimes(1);
  });

  it("prevents an artist already in an active battle from accepting another", async () => {
    const { service, manager, battle, participants } = createHarness();
    manager.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('INNER JOIN "live_arena"."battles"')
          ? [{ id: "another-active-battle" }]
          : [],
      ),
    );

    await expect(service.accept(battleId, opponentId)).rejects.toThrow(
      "already participating in an active battle",
    );
    expect(battle.status).toBe(BattleStatus.OPEN);
    expect(participants.save).not.toHaveBeenCalled();
  });

  it("prevents acceptance when the challenge creator is in a different active battle", async () => {
    const { service, manager, battle, participants } = createHarness();
    manager.query.mockImplementation(
      (sql: string, parameters: unknown[]) =>
        Promise.resolve(
          sql.includes('INNER JOIN "live_arena"."battles"') &&
            parameters[0] === creatorId
            ? [{ id: "another-active-battle" }]
            : [],
        ),
    );

    await expect(service.accept(battleId, opponentId)).rejects.toThrow(
      "already participating in an active battle",
    );
    expect(battle.status).toBe(BattleStatus.OPEN);
    expect(participants.save).not.toHaveBeenCalled();
  });

  it("allows only the creator to cancel an open battle", async () => {
    const unauthorized = createHarness();
    await expect(
      unauthorized.service.cancel(battleId, opponentId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(unauthorized.battle.status).toBe(BattleStatus.OPEN);

    const authorized = createHarness();
    await expect(
      authorized.service.cancel(battleId, creatorId),
    ).resolves.toMatchObject({ status: BattleStatus.CANCELLED });
  });

  it("returns an accepted battle to OPEN when its opponent withdraws", async () => {
    const { service, battle, participants } = createHarness(BattleStatus.ACCEPTED);
    participants.findOne.mockResolvedValue(
      Object.assign(new BattleParticipantEntity(), {
        battleId,
        userId: opponentId,
        role: BattleParticipantRole.OPPONENT,
        status: BattleParticipantStatus.JOINED,
      }),
    );

    await expect(service.withdraw(battleId, opponentId)).resolves.toMatchObject({
      status: BattleStatus.OPEN,
    });
    expect(battle.status).toBe(BattleStatus.OPEN);
    expect(participants.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: BattleParticipantStatus.WITHDRAWN }),
    );
  });

  it("prevents withdrawing after a live session has started", async () => {
    const { service, battle, sessions, participants } = createHarness(
      BattleStatus.ACCEPTED,
    );
    participants.findOne.mockResolvedValue(
      Object.assign(new BattleParticipantEntity(), {
        battleId,
        userId: opponentId,
        role: BattleParticipantRole.OPPONENT,
        status: BattleParticipantStatus.JOINED,
      }),
    );
    sessions.findOne.mockResolvedValue(
      Object.assign(new LiveSessionEntity(), {
        battleId,
        status: LiveSessionStatus.LIVE,
      }),
    );

    await expect(service.withdraw(battleId, opponentId)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(battle.status).toBe(BattleStatus.ACCEPTED);
    expect(participants.save).not.toHaveBeenCalled();
  });
});

describe("Live Arena database migration", () => {
  it("uses only the live_arena schema with synchronization disabled", () => {
    const options = getLiveArenaDatabaseOptions("postgresql://unused");

    expect(options.schema).toBe("live_arena");
    expect(options.synchronize).toBe(false);
    expect(options.migrationsRun).toBe(false);
  });

  describe("Live session database migration", () => {
    it("stores sessions in live_arena and permits only one active session per battle", async () => {
      const migration = new CreateLiveSessions1710000001000();
      const queryRunner = {
        query: jest.fn().mockResolvedValue(undefined),
      };

      await migration.up(queryRunner as unknown as QueryRunner);
      const statements = queryRunner.query.mock.calls.map(([sql]) => sql as string);

      expect(
        statements.some((sql) =>
          sql.includes('"live_arena"."live_sessions"'),
        ),
      ).toBe(true);
      expect(
        statements.some((sql) =>
          sql.includes('REFERENCES "live_arena"."battles"("id")'),
        ),
      ).toBe(true);
      expect(
        statements.some(
          (sql) =>
            sql.includes('"uq_live_sessions_one_active_per_battle"') &&
            sql.includes("'STARTING', 'LIVE', 'ENDING'"),
        ),
      ).toBe(true);
    });
  });

  describe("Competition lifecycle database migration", () => {
    it("adds readiness and persisted timer fields only under live_arena", async () => {
      const migration = new AddCompetitionLifecycle1710000002000();
      const queryRunner = {
        query: jest.fn().mockResolvedValue(undefined),
      };

      await migration.up(queryRunner as unknown as QueryRunner);
      const statements = queryRunner.query.mock.calls.map(([sql]) => sql as string);

      expect(
        statements.some((sql) =>
          sql.includes('"competition_started_at" timestamptz'),
        ),
      ).toBe(true);
      expect(
        statements.some((sql) =>
          sql.includes('"submission_deadline_at" timestamptz'),
        ),
      ).toBe(true);
      expect(
        statements.some((sql) => sql.includes('"creator_ready_at" timestamptz')),
      ).toBe(true);
      expect(
        statements.every(
          (sql) => !/\b(?:CREATE|ALTER|DROP)\s+(?:TABLE|SCHEMA)\s+"public"/i.test(sql),
        ),
      ).toBe(true);
    });
  });

  describe("Battle duration options migration", () => {
    it("allows new five-minute increments and preserves historical 60-minute rows", async () => {
      const migration = new ExpandBattleDurationOptions1710000004000();
      const queryRunner = {
        query: jest.fn().mockResolvedValue(undefined),
      };

      await migration.up(queryRunner as unknown as QueryRunner);
      const statements = queryRunner.query.mock.calls.map(([sql]) => sql as string);

      expect(
        statements.some((sql) =>
          sql.includes('CHECK ("duration_minutes" IN (5, 10, 15, 20, 25, 30, 60))'),
        ),
      ).toBe(true);
    });

    it("does not roll back the constraint while new-duration battles exist", async () => {
      const migration = new ExpandBattleDurationOptions1710000004000();
      const queryRunner = {
        query: jest.fn().mockResolvedValue([{ count: 1 }]),
      };

      await expect(
        migration.down(queryRunner as unknown as QueryRunner),
      ).rejects.toThrow("Cannot revert battle duration options");
      expect(queryRunner.query).toHaveBeenCalledTimes(1);
    });
  });

  it("creates the battle tables in live_arena and never mutates public", async () => {
    const migration = new CreateLiveArenaBattles1710000000000();
    const queryRunner = {
      query: jest.fn().mockResolvedValue(undefined),
    };

    await migration.up(queryRunner as unknown as QueryRunner);
    const statements = queryRunner.query.mock.calls.map(([sql]) => sql as string);

    expect(statements.some((sql) => sql.includes('"live_arena"."battles"'))).toBe(
      true,
    );
    expect(
      statements.some((sql) =>
        sql.includes('"live_arena"."battle_participants"'),
      ),
    ).toBe(true);
    expect(
      statements.some((sql) => sql.includes('REFERENCES "public"."users"("id")')),
    ).toBe(true);
    expect(
      statements.some((sql) => /\b(?:CREATE|ALTER|DROP)\s+(?:TABLE|SCHEMA)\s+"public"/i.test(sql)),
    ).toBe(false);
  });
});
