import { ConflictException, ForbiddenException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DataSource, EntityManager } from "typeorm";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { BattleEntity } from "../battles/entities/battle.entity";
import { ArtworkSubmissionEntity } from "../submissions/entities/artwork-submission.entity";
import {
  BattleParticipantRole,
  BattleParticipantStatus,
  BattleStatus,
} from "../battles/enums/battle.enums";
import { LiveArenaGateway } from "./live-arena.gateway";
import { LiveSessionEntity } from "./entities/live-session.entity";
import {
  CompetitionPhase,
  LiveSessionStatus,
  SpectatorReaction,
} from "./live-session.enums";
import { LiveKitService } from "./livekit.service";
import { LiveSessionsService } from "./live-sessions.service";

const battleId = "86a59fc7-3df0-44d0-bf6d-02f479bcfa00";
const creatorId = "7e8f6101-a998-4b54-a162-f0dca62403e0";
const opponentId = "96418ee2-180a-4a56-9cf9-27c32b9dc508";
const sessionId = "c04f0390-0ca5-4db4-b11e-dd2cbf3433da";
const spectatorId = "82db4ec2-d87d-4c5a-9ab2-3df0ad1a580b";

function createHarness(initialStatus = BattleStatus.ACCEPTED) {
  const battle = Object.assign(new BattleEntity(), {
    id: battleId,
    creatorUserId: creatorId,
    status: initialStatus,
    durationMinutes: 30,
    updatedAt: new Date("2026-01-01T00:00:00Z"),
  });
  const participants = [
    Object.assign(new BattleParticipantEntity(), {
      battleId,
      userId: creatorId,
      role: BattleParticipantRole.CREATOR,
      status: BattleParticipantStatus.JOINED,
    }),
    Object.assign(new BattleParticipantEntity(), {
      battleId,
      userId: opponentId,
      role: BattleParticipantRole.OPPONENT,
      status: BattleParticipantStatus.JOINED,
    }),
  ];
  const sessions: LiveSessionEntity[] = [];

  const battlesRepository = {
    findOne: jest.fn(async () => battle),
    save: jest.fn(async (value: BattleEntity) => value),
  };
  const participantsRepository = {
    find: jest.fn(async () => participants),
    findOne: jest.fn(async (options: { where: Record<string, unknown> }) =>
      participants.find(
        (participant) =>
          participant.battleId === options.where.battleId &&
          participant.userId === options.where.userId &&
          participant.status === options.where.status,
      ) ?? null,
    ),
  };
  const sessionsRepository = {
    create: jest.fn((values: Partial<LiveSessionEntity>) =>
      Object.assign(new LiveSessionEntity(), values, {
        id: sessionId,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      }),
    ),
    findOne: jest.fn(async (options: { where: Record<string, unknown> }) => {
      const where = options.where;
      if (typeof where.id === "string") {
        const statusFilter = where.status as { value?: string[] } | undefined;
        return (
          sessions.find(
            (session) =>
              session.id === where.id &&
              (!where.status ||
                (statusFilter?.value
                  ? statusFilter.value.includes(session.status)
                  : session.status === where.status)),
          ) ?? null
        );
      }

      const statusFilter = where.status as { value?: string[] } | undefined;
      return (
        sessions.find(
          (session) =>
            session.battleId === where.battleId &&
            (!statusFilter?.value ||
              statusFilter.value.includes(session.status)),
        ) ?? null
      );
    }),
    save: jest.fn(async (value: LiveSessionEntity) => {
      const index = sessions.findIndex((session) => session.id === value.id);
      if (index < 0) {
        sessions.push(value);
      } else {
        sessions[index] = value;
      }
      return value;
    }),
    update: jest.fn(
      async (
        where: { id: string; status: LiveSessionStatus },
        values: Partial<LiveSessionEntity>,
      ) => {
        const session = sessions.find(
          (item) => item.id === where.id && item.status === where.status,
        );
        if (session) {
          Object.assign(session, values);
        }
        return { affected: session ? 1 : 0 };
      },
    ),
    findOneByOrFail: jest.fn(async (where: { id: string }) => {
      const session = sessions.find((item) => item.id === where.id);
      if (!session) {
        throw new Error("Live session not found");
      }
      return session;
    }),
    find: jest.fn(async () => sessions.filter((session) => session.status === LiveSessionStatus.LIVE)),
  };

  const submissions: { battleId: string; artistId: string }[] = [];
  const submissionsRepository = {
    find: jest.fn(async (options?: { where?: { battleId?: string } }) =>
      submissions.filter(
        (item) =>
          !options?.where?.battleId || item.battleId === options.where.battleId,
      ),
    ),
  };

  const getRepository = jest.fn((entity: unknown) => {
    if (entity === BattleEntity) {
      return battlesRepository;
    }
    if (entity === BattleParticipantEntity) {
      return participantsRepository;
    }
    if (entity === ArtworkSubmissionEntity) {
      return submissionsRepository;
    }
    return sessionsRepository;
  });
  const manager = {
    getRepository,
    query: jest.fn().mockResolvedValue([]),
  };
  const dataSource = {
    transaction: jest.fn(
      <T>(work: (transactionManager: EntityManager) => Promise<T>) =>
        work(manager as unknown as EntityManager),
    ),
    getRepository,
  };
  const liveKit = {
    createRoom: jest.fn().mockResolvedValue(undefined),
    createArtistToken: jest.fn().mockResolvedValue({ token: "artist-token" }),
    endRoom: jest.fn().mockResolvedValue(undefined),
    getClientUrl: jest.fn().mockReturnValue("wss://live.example.test"),
    isSpectatorConnected: jest.fn().mockResolvedValue(true),
  };
  const gateway = { emit: jest.fn() };
  const config = {
    get: jest.fn((key: string) => (key === "MAX_COMPETITION_DURATION_MINUTES" ? "30" : undefined)),
  };
  const service = new LiveSessionsService(
    dataSource as unknown as DataSource,
    liveKit as unknown as LiveKitService,
    gateway as unknown as LiveArenaGateway,
    config as unknown as ConfigService,
  );

  return {
    service,
    battle,
    sessions,
    submissions,
    liveKit,
    gateway,
    participants,
    manager,
  };
}

describe("LiveSessionsService.start", () => {
  it("creates one room for a fully joined accepted battle and safely handles repeat starts", async () => {
    const { service, battle, sessions, liveKit, gateway } = createHarness();
    const artist: AuthenticatedArtist = { id: creatorId };

    const started = await service.start(battleId, artist);
    const repeated = await service.start(battleId, artist);

    expect(started.status).toBe(LiveSessionStatus.LIVE);
    expect(started.roomName).toContain(battleId);
    expect(repeated.sessionId).toBe(started.sessionId);
    expect(battle.status).toBe(BattleStatus.LIVE);
    expect(sessions).toHaveLength(1);
    expect(liveKit.createRoom).toHaveBeenCalledTimes(1);
    expect(gateway.emit).toHaveBeenCalledTimes(1);
    expect(gateway.emit).toHaveBeenCalledWith(
      "live_session.started",
      expect.objectContaining({ battleId, sessionId }),
    );
  });

  it("rejects starting a battle that has not been accepted", async () => {
    const { service, liveKit } = createHarness(BattleStatus.OPEN);

    await expect(
      service.start(battleId, { id: creatorId }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(liveKit.createRoom).not.toHaveBeenCalled();
  });

  it("rejects starting when the opponent is not joined", async () => {
    const { service, participants, liveKit } = createHarness();
    participants.splice(1, 1);

    await expect(
      service.start(battleId, { id: creatorId }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(liveKit.createRoom).not.toHaveBeenCalled();
  });

  it("rejects starting when either artist has another active battle", async () => {
    const { service, liveKit, manager } = createHarness();
    manager.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('INNER JOIN "live_arena"."battles"')
          ? [{ id: "another-active-battle" }]
          : [],
      ),
    );

    await expect(
      service.start(battleId, { id: creatorId }),
    ).rejects.toThrow("already participating in an active battle");
    expect(liveKit.createRoom).not.toHaveBeenCalled();
  });

  it("rejects issuing an artist token when the artist has another active battle", async () => {
    const { service, sessions, liveKit, manager } = createHarness(
      BattleStatus.LIVE,
    );
    sessions.push(
      Object.assign(new LiveSessionEntity(), {
        id: sessionId,
        battleId,
        roomName: `artist-arena-${battleId}`,
        status: LiveSessionStatus.LIVE,
      }),
    );
    manager.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('INNER JOIN "live_arena"."battles"')
          ? [{ id: "another-active-battle" }]
          : [],
      ),
    );

    await expect(
      service.getArtistToken(battleId, { id: creatorId }),
    ).rejects.toThrow("already participating in an active battle");
    expect(liveKit.createArtistToken).not.toHaveBeenCalled();
  });

  it("issues an artist token when the artist has no other active battle", async () => {
    const { service, sessions, liveKit } = createHarness(BattleStatus.LIVE);
    sessions.push(
      Object.assign(new LiveSessionEntity(), {
        id: sessionId,
        battleId,
        roomName: `artist-arena-${battleId}`,
        status: LiveSessionStatus.LIVE,
      }),
    );

    await expect(
      service.getArtistToken(battleId, { id: creatorId }),
    ).resolves.toMatchObject({
      token: "artist-token",
      battleId,
      sessionId,
      role: BattleParticipantRole.CREATOR,
    });
    expect(liveKit.createArtistToken).toHaveBeenCalledWith(
      `artist-arena-${battleId}`,
      creatorId,
      BattleParticipantRole.CREATOR,
      battleId,
    );
  });

});

describe("LiveSessionsService competition lifecycle", () => {
  it("starts the competition only after both joined artists are ready", async () => {
    const { service, sessions, gateway } = createHarness();
    await service.start(battleId, { id: creatorId });

    const creatorState = await service.markReady(battleId, { id: creatorId });
    expect(creatorState.phase).toBe(CompetitionPhase.WAITING_FOR_READY);
    expect(creatorState.readiness).toMatchObject({
      creator: true,
      opponent: false,
    });

    await expect(
      service.markReady(battleId, {
        id: "82db4ec2-d87d-4c5a-9ab2-3df0ad1a580b",
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const opponentState = await service.markReady(battleId, { id: opponentId });
    expect(opponentState.phase).toBe(CompetitionPhase.COMPETITION);
    expect(opponentState.durationMinutes).toBe(30);
    expect(opponentState.competitionEndsAt).toBeTruthy();
    expect(sessions[0].competitionStartedAt).toBeInstanceOf(Date);
    expect(gateway.emit).toHaveBeenCalledWith(
      "battle.started",
      expect.objectContaining({ battleId, durationMinutes: 30 }),
    );

    const startedAt = sessions[0].competitionStartedAt;
    await service.markReady(battleId, { id: opponentId });
    expect(sessions[0].competitionStartedAt).toBe(startedAt);
    expect(gateway.emit.mock.calls.filter(([event]) => event === "battle.started")).toHaveLength(1);
  });

  it("recovers expired competition and submission deadlines from persisted timestamps", async () => {
    const { service, sessions, submissions, battle, gateway } = createHarness();
    await service.start(battleId, { id: creatorId });
    await service.markReady(battleId, { id: creatorId });
    await service.markReady(battleId, { id: opponentId });
    sessions[0].competitionEndsAt = new Date(Date.now() - 1000);

    const submissionState = await service.getCompetitionState(battleId);
    expect(submissionState.phase).toBe(CompetitionPhase.SUBMISSION);
    expect(battle.status).toBe(BattleStatus.SUBMISSION);
    expect(sessions[0].submissionStartedAt).toEqual(sessions[0].competitionEndsAt);
    expect(gateway.emit).toHaveBeenCalledWith(
      "submission.started",
      expect.objectContaining({ battleId }),
    );

    submissions.push(
      { battleId, artistId: creatorId },
      { battleId, artistId: opponentId },
    );
    sessions[0].submissionDeadlineAt = new Date(Date.now() - 1000);
    const judgingState = await service.getCompetitionState(battleId);
    expect(judgingState.phase).toBe(CompetitionPhase.READY_FOR_JUDGING);
    expect(battle.status).toBe(BattleStatus.READY_FOR_JUDGING);
    expect(gateway.emit).toHaveBeenCalledWith(
      "submission.deadline.expired",
      expect.objectContaining({ battleId }),
    );
  });
});

describe("LiveSessionsService spectator reactions", () => {
  function addLiveSession(sessions: LiveSessionEntity[]) {
    sessions.push(
      Object.assign(new LiveSessionEntity(), {
        id: sessionId,
        battleId,
        roomName: `artist-arena-${battleId}`,
        status: LiveSessionStatus.LIVE,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      }),
    );
  }

  it("broadcasts an allowed reaction from a connected spectator", async () => {
    const { service, sessions, liveKit, gateway } = createHarness(
      BattleStatus.LIVE,
    );
    addLiveSession(sessions);

    await service.react(
      battleId,
      { id: spectatorId },
      SpectatorReaction.HEART,
    );

    expect(liveKit.isSpectatorConnected).toHaveBeenCalledWith(
      `artist-arena-${battleId}`,
      spectatorId,
    );
    expect(gateway.emit).toHaveBeenCalledWith(
      "battle.reaction",
      expect.objectContaining({
        battleId,
        sessionId,
        reaction: SpectatorReaction.HEART,
      }),
    );
  });

  it("rejects artist reactions and spectators who have not joined the room", async () => {
    const artistHarness = createHarness(BattleStatus.LIVE);
    addLiveSession(artistHarness.sessions);
    await expect(
      artistHarness.service.react(
        battleId,
        { id: creatorId },
        SpectatorReaction.THUMBS_UP,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(artistHarness.liveKit.isSpectatorConnected).not.toHaveBeenCalled();

    const spectatorHarness = createHarness(BattleStatus.LIVE);
    addLiveSession(spectatorHarness.sessions);
    spectatorHarness.liveKit.isSpectatorConnected.mockResolvedValue(false);
    await expect(
      spectatorHarness.service.react(
        battleId,
        { id: spectatorId },
        SpectatorReaction.THUMBS_UP,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(spectatorHarness.gateway.emit).not.toHaveBeenCalled();
  });

  it("cancels battle and ends room at submission deadline when 0 submissions exist", async () => {
    const harness = createHarness(BattleStatus.SUBMISSION);
    addLiveSession(harness.sessions);
    const session = harness.sessions[0];
    session.competitionPhase = CompetitionPhase.SUBMISSION;
    session.submissionDeadlineAt = new Date(Date.now() - 10_000);

    const state = await harness.service.getCompetitionState(battleId);

    expect(state.status).toBe(BattleStatus.CANCELLED);
    expect(state.phase).toBe(CompetitionPhase.COMPLETED);
    expect(harness.battle.status).toBe(BattleStatus.CANCELLED);
    expect(session.status).toBe(LiveSessionStatus.ENDED);
    expect(session.endedAt).toBeInstanceOf(Date);
    expect(harness.liveKit.endRoom).toHaveBeenCalledWith(session.roomName);
    expect(harness.gateway.emit).toHaveBeenCalledWith(
      "battle.status.changed",
      expect.objectContaining({
        battleId,
        previousStatus: BattleStatus.SUBMISSION,
        status: BattleStatus.CANCELLED,
      }),
    );
    expect(harness.gateway.emit).toHaveBeenCalledWith(
      "live_session.ended",
      expect.objectContaining({ battleId, sessionId }),
    );
  });

  it("cancels battle and ends room at submission deadline when only 1 submission exists", async () => {
    const harness = createHarness(BattleStatus.SUBMISSION);
    addLiveSession(harness.sessions);
    const session = harness.sessions[0];
    session.competitionPhase = CompetitionPhase.SUBMISSION;
    session.submissionDeadlineAt = new Date(Date.now() - 10_000);
    harness.submissions.push({ battleId, artistId: creatorId });

    const state = await harness.service.getCompetitionState(battleId);

    expect(state.status).toBe(BattleStatus.CANCELLED);
    expect(state.phase).toBe(CompetitionPhase.COMPLETED);
    expect(harness.battle.status).toBe(BattleStatus.CANCELLED);
    expect(session.status).toBe(LiveSessionStatus.ENDED);
    expect(harness.liveKit.endRoom).toHaveBeenCalledWith(session.roomName);
  });

  it("advances to READY_FOR_JUDGING at submission deadline when both joined artists submitted", async () => {
    const harness = createHarness(BattleStatus.SUBMISSION);
    addLiveSession(harness.sessions);
    const session = harness.sessions[0];
    session.competitionPhase = CompetitionPhase.SUBMISSION;
    session.submissionDeadlineAt = new Date(Date.now() - 10_000);
    harness.submissions.push(
      { battleId, artistId: creatorId },
      { battleId, artistId: opponentId },
    );

    const state = await harness.service.getCompetitionState(battleId);

    expect(state.status).toBe(BattleStatus.READY_FOR_JUDGING);
    expect(state.phase).toBe(CompetitionPhase.READY_FOR_JUDGING);
    expect(harness.battle.status).toBe(BattleStatus.READY_FOR_JUDGING);
    expect(harness.liveKit.endRoom).not.toHaveBeenCalled();
  });
});
