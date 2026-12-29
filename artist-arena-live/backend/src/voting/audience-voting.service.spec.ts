import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DataSource, EntityManager, QueryRunner } from "typeorm";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { BattleEntity } from "../battles/entities/battle.entity";
import {
  BattleParticipantStatus,
  BattleStatus,
} from "../battles/enums/battle.enums";
import { AiJudgingResultEntity } from "../submissions/entities/ai-judging-result.entity";
import { LiveArenaGateway } from "../livekit/live-arena.gateway";
import { LiveSessionEntity } from "../livekit/entities/live-session.entity";
import { LiveKitService } from "../livekit/livekit.service";
import { LiveSessionStatus } from "../livekit/live-session.enums";
import { AddAudienceVoting1710000007000 } from "../database/migrations/1710000007000-AddAudienceVoting";
import {
  AudienceOutcome,
  AudienceVotingStatus,
  AudienceVoteScenario,
} from "./audience-voting.enums";
import { AudienceVoteEntity } from "./entities/audience-vote.entity";
import { AudienceVoteSimulationEntity } from "./entities/audience-vote-simulation.entity";
import { AudienceVotingSessionEntity } from "./entities/audience-voting-session.entity";
import {
  AudienceVotingService,
  calculateAudienceOutcome,
  resolveAudienceVotingDurationSeconds,
} from "./audience-voting.service";

const battleId = "86a59fc7-3df0-44d0-bf6d-02f479bcfa00";
const artistAId = "7e8f6101-a998-4b54-a162-f0dca62403e0";
const artistBId = "96418ee2-180a-4a56-9cf9-27c32b9dc508";
const spectatorId = "82db4ec2-d87d-4c5a-9ab2-3df0ad1a580b";

function createHarness(options: {
  isArtist?: boolean;
  hasVoted?: boolean;
  deadline?: Date;
  nodeEnvironment?: string;
  simulatorEnabled?: string;
  aiSucceeded?: boolean;
  aiStatus?: "SUCCEEDED" | "FAILED" | "PROCESSING" | "NOT_STARTED";
  aiFailureReason?: string | null;
} = {}) {
  const battle = Object.assign(new BattleEntity(), {
    id: battleId,
    creatorUserId: artistAId,
    status: BattleStatus.AUDIENCE_VOTING,
  });
  const voting = Object.assign(new AudienceVotingSessionEntity(), {
    id: "c04f0390-0ca5-4db4-b11e-dd2cbf3433da",
    battleId,
    artistAId,
    artistBId,
    status: AudienceVotingStatus.OPEN,
    openedAt: new Date(Date.now() - 10_000),
    deadlineAt: options.deadline ?? new Date(Date.now() + 50_000),
    closedAt: null,
    artistAVotes: 0,
    artistBVotes: 0,
    artistAPercentage: 0,
    artistBPercentage: 0,
    totalValidVotes: 0,
    outcome: null,
  });
  const liveSession = Object.assign(new LiveSessionEntity(), {
    battleId,
    roomName: "test-room",
    status: LiveSessionStatus.LIVE,
  });
  const storedVotes: AudienceVoteEntity[] = [];
  const participantsRepository = {
    findOne: jest.fn(async () =>
      options.isArtist
        ? Object.assign(new BattleParticipantEntity(), {
            battleId,
            userId: spectatorId,
            status: BattleParticipantStatus.JOINED,
          })
        : null,
    ),
  };
  const votingRepository = {
    findOne: jest.fn(async () => voting),
    save: jest.fn(async (value: AudienceVotingSessionEntity) => value),
  };
  const votesRepository = {
    findOne: jest.fn(async () =>
      options.hasVoted ? storedVotes[0] ?? { id: "existing-vote" } : null,
    ),
    create: jest.fn((values: Partial<AudienceVoteEntity>) =>
      Object.assign(new AudienceVoteEntity(), values),
    ),
    save: jest.fn(async (value: AudienceVoteEntity | AudienceVoteEntity[]) => {
      const values = Array.isArray(value) ? value : [value];
      storedVotes.push(...values);
      return value;
    }),
    count: jest.fn(async (_options?: { where?: Record<string, unknown> }) => 0),
  };
  let simulationSequence = 0;
  const simulationsRepository = {
    create: jest.fn((values: Partial<AudienceVoteSimulationEntity>) =>
      Object.assign(new AudienceVoteSimulationEntity(), values, {
        id: `simulation-${++simulationSequence}`,
      }),
    ),
    save: jest.fn(async (value: AudienceVoteSimulationEntity) => value),
  };
  const judgingRepository = {
    findOne: jest.fn().mockResolvedValue(
      options.aiStatus
        ? Object.assign(new AiJudgingResultEntity(), {
            battleId,
            status: options.aiStatus,
            failureReason: options.aiFailureReason ?? null,
            evaluationResult:
              options.aiStatus === "SUCCEEDED" ? { status: "SUCCEEDED" } : null,
          })
        : options.aiSucceeded
          ? Object.assign(new AiJudgingResultEntity(), {
              battleId,
              status: "SUCCEEDED",
              evaluationResult: { status: "SUCCEEDED" },
            })
          : null,
    ),
  };
  const repositories = new Map<unknown, unknown>([
    [BattleEntity, { findOne: jest.fn(async () => battle), save: jest.fn(async (value: BattleEntity) => value) }],
    [BattleParticipantEntity, participantsRepository],
    [AudienceVotingSessionEntity, votingRepository],
    [AudienceVoteEntity, votesRepository],
    [AudienceVoteSimulationEntity, simulationsRepository],
    [AiJudgingResultEntity, judgingRepository],
    [
      LiveSessionEntity,
      {
        findOne: jest.fn().mockResolvedValue(liveSession),
        save: jest.fn(async (value: LiveSessionEntity) => value),
      },
    ],
  ]);
  const manager = {
    getRepository: jest.fn((entity: unknown) => repositories.get(entity)),
  };
  const dataSource = {
    getRepository: jest.fn((entity: unknown) => repositories.get(entity)),
    transaction: jest.fn(
      <T>(work: (transactionManager: EntityManager) => Promise<T>) =>
        work(manager as unknown as EntityManager),
    ),
  };
  const liveKit = {
    isSpectatorConnected: jest.fn().mockResolvedValue(true),
    endRoom: jest.fn().mockResolvedValue(undefined),
  };
  const gateway = { emit: jest.fn() };
  const configValues: Record<string, string | undefined> = {
    NODE_ENV: options.nodeEnvironment ?? "test",
    ENABLE_AUDIENCE_VOTE_SIMULATOR: options.simulatorEnabled,
    AUDIENCE_VOTE_SIMULATOR_KEY: "local-simulator-secret",
  };
  const config = {
    get: jest.fn((key: string) => configValues[key]),
  };
  const service = new AudienceVotingService(
    dataSource as unknown as DataSource,
    liveKit as unknown as LiveKitService,
    gateway as unknown as LiveArenaGateway,
    config as unknown as ConfigService,
  );
  return {
    service,
    battle,
    voting,
    liveSession,
    storedVotes,
    votesRepository,
    votingRepository,
    simulationsRepository,
    liveKit,
    gateway,
  };
}

describe("audience voting outcome calculation", () => {
  it("uses the three-vote threshold and distinguishes wins, ties, insufficient votes and skipped voting", () => {
    expect(calculateAudienceOutcome(2, 1).outcome).toBe(
      AudienceOutcome.ARTIST_A_WINS,
    );
    expect(calculateAudienceOutcome(1, 2).outcome).toBe(
      AudienceOutcome.ARTIST_B_WINS,
    );
    expect(calculateAudienceOutcome(2, 2).outcome).toBe(AudienceOutcome.TIE);
    expect(calculateAudienceOutcome(1, 1).outcome).toBe(
      AudienceOutcome.INSUFFICIENT_VOTES,
    );
    expect(calculateAudienceOutcome(0, 0, false).outcome).toBe(
      AudienceOutcome.NOT_HELD,
    );
    expect(calculateAudienceOutcome(2, 1)).toMatchObject({
      totalValidVotes: 3,
      artistAPercentage: 66.67,
      artistBPercentage: 33.33,
    });
  });

  it("uses shortened durations only in development and always fixes production at ten minutes", () => {
    expect(resolveAudienceVotingDurationSeconds("development", "12")).toBe(12);
    expect(resolveAudienceVotingDurationSeconds("production", "12")).toBe(600);
    expect(resolveAudienceVotingDurationSeconds("test", "12")).toBe(600);
    expect(() =>
      resolveAudienceVotingDurationSeconds("development", "601"),
    ).toThrow("must be an integer from 1 to 600");
  });
});

describe("AudienceVotingService", () => {
  it("accepts one vote from an authenticated connected spectator as a real vote", async () => {
    const { service, storedVotes, gateway } = createHarness();

    await expect(
      service.castVote(battleId, artistAId, { id: spectatorId }),
    ).resolves.toEqual({ battleId, accepted: true });

    expect(storedVotes).toHaveLength(1);
    expect(storedVotes[0]).toMatchObject({
      battleId,
      spectatorId,
      artistId: artistAId,
      isSimulated: false,
      simulationRunId: null,
    });
    expect(gateway.emit).toHaveBeenCalledWith(
      "audience.vote.received",
      { battleId },
    );
  });

  it("rejects artists and repeat votes", async () => {
    const artistHarness = createHarness({ isArtist: true });
    await expect(
      artistHarness.service.castVote(battleId, artistAId, { id: spectatorId }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(artistHarness.liveKit.isSpectatorConnected).not.toHaveBeenCalled();

    const battleArtistHarness = createHarness();
    await expect(
      battleArtistHarness.service.castVote(battleId, artistAId, {
        id: artistAId,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const repeatHarness = createHarness({ hasVoted: true });
    await expect(
      repeatHarness.service.castVote(battleId, artistAId, { id: spectatorId }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repeatHarness.storedVotes).toHaveLength(0);
  });

  it("closes instead of accepting a vote once the persisted deadline expires", async () => {
    const { service, voting, votesRepository, storedVotes } = createHarness({
      deadline: new Date(Date.now() - 1000),
    });
    votesRepository.count.mockImplementation(async (options) =>
      options?.where?.artistId === artistAId ? 2 : 1,
    );

    await expect(
      service.castVote(battleId, artistBId, { id: spectatorId }),
    ).rejects.toThrow("deadline has passed");

    expect(storedVotes).toHaveLength(0);
    expect(voting.status).toBe(AudienceVotingStatus.CLOSED);
    expect(voting.outcome).toBe(AudienceOutcome.ARTIST_A_WINS);
    expect(voting.totalValidVotes).toBe(3);
  });

  it("stores simulator votes separately and never modifies real vote totals", async () => {
    const { service, voting, storedVotes } = createHarness({
      nodeEnvironment: "development",
      simulatorEnabled: "true",
    });

    const result = await service.runSimulation(battleId, {
      scenario: AudienceVoteScenario.TIE,
      artistAVotes: 2,
      artistBVotes: 2,
    });

    expect(result).toMatchObject({
      isSimulated: true,
      artistAVotes: 2,
      artistBVotes: 2,
      outcome: AudienceOutcome.TIE,
    });
    expect(storedVotes).toHaveLength(4);
    expect(storedVotes.every((vote) => vote.isSimulated)).toBe(true);
    expect(voting.status).toBe(AudienceVotingStatus.OPEN);
    expect(voting.totalValidVotes).toBe(0);
  });

  it("does not enable the simulator outside local development", async () => {
    const { service } = createHarness({
      nodeEnvironment: "production",
      simulatorEnabled: "true",
    });
    await expect(
      service.runSimulation(battleId, {
        scenario: AudienceVoteScenario.NOT_HELD,
        artistAVotes: 0,
        artistBVotes: 0,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("completes automatically only after both AI and audience outcomes are persisted", async () => {
    const incomplete = createHarness({ aiSucceeded: false });
    Object.assign(incomplete.voting, {
      status: AudienceVotingStatus.CLOSED,
      outcome: AudienceOutcome.ARTIST_A_WINS,
      closedAt: new Date(),
    });
    await incomplete.service.completeIfReady(battleId);
    expect(incomplete.battle.status).toBe(BattleStatus.AUDIENCE_VOTING);

    const cancelled = createHarness({ aiSucceeded: true });
    cancelled.battle.status = BattleStatus.CANCELLED;
    Object.assign(cancelled.voting, {
      status: AudienceVotingStatus.CLOSED,
      outcome: AudienceOutcome.ARTIST_A_WINS,
      closedAt: new Date(),
    });
    await cancelled.service.completeIfReady(battleId);
    expect(cancelled.battle.status).toBe(BattleStatus.CANCELLED);

    const ready = createHarness({ aiSucceeded: true });
    Object.assign(ready.voting, {
      status: AudienceVotingStatus.CLOSED,
      outcome: AudienceOutcome.TIE,
      closedAt: new Date(),
    });
    await ready.service.completeIfReady(battleId);
    expect(ready.battle.status).toBe(BattleStatus.COMPLETED);
    expect(ready.liveSession.status).toBe(LiveSessionStatus.ENDED);
    expect(ready.liveSession.competitionPhase).toBe("COMPLETED");
    expect(ready.gateway.emit).toHaveBeenCalledWith(
      "battle.status.changed",
      expect.objectContaining({ status: BattleStatus.COMPLETED }),
    );
    expect(ready.liveKit.endRoom).toHaveBeenCalledWith("test-room");
  });
});

describe("AudienceVotingService.completeIfReady with AI terminal failure", () => {
  it("completes battle, emits events, and ends room when AI is FAILED and voting is CLOSED", async () => {
    const harness = createHarness({
      aiStatus: "FAILED",
      aiFailureReason: "Gemini API timed out",
    });
    harness.voting.status = AudienceVotingStatus.CLOSED;
    harness.voting.outcome = AudienceOutcome.ARTIST_A_WINS as unknown as null;

    await harness.service.completeIfReady(battleId);

    expect(harness.battle.status).toBe(BattleStatus.COMPLETED);
    expect(harness.liveSession.status).toBe(LiveSessionStatus.ENDED);
    expect(harness.liveKit.endRoom).toHaveBeenCalledWith(harness.liveSession.roomName);
    expect(harness.gateway.emit).toHaveBeenCalledWith(
      "battle.status.changed",
      expect.objectContaining({
        battleId,
        status: BattleStatus.COMPLETED,
      }),
    );
  });

  it("does not complete battle when AI is PROCESSING and voting is CLOSED", async () => {
    const harness = createHarness({ aiStatus: "PROCESSING" });
    harness.voting.status = AudienceVotingStatus.CLOSED;
    harness.voting.outcome = AudienceOutcome.ARTIST_A_WINS as unknown as null;

    await harness.service.completeIfReady(battleId);

    expect(harness.battle.status).toBe(BattleStatus.AUDIENCE_VOTING);
    expect(harness.liveKit.endRoom).not.toHaveBeenCalled();
  });
});

describe("audience voting migration", () => {
  it("adds independent real and simulated uniqueness constraints in live_arena", async () => {
    const migration = new AddAudienceVoting1710000007000();
    const queryRunner = { query: jest.fn().mockResolvedValue(undefined) };

    await migration.up(queryRunner as unknown as QueryRunner);
    const statements = queryRunner.query.mock.calls.map(([sql]) => sql as string);

    expect(
      statements.some(
        (sql) =>
          sql.includes('"uq_audience_votes_battle_spectator"') &&
          sql.includes('"is_simulated" = false'),
      ),
    ).toBe(true);
    expect(
      statements.some(
        (sql) =>
          sql.includes('"uq_audience_votes_simulation_voter"') &&
          sql.includes('"is_simulated" = true'),
      ),
    ).toBe(true);
    expect(
      statements.every(
        (sql) => !/\b(?:CREATE|ALTER|DROP)\s+(?:TABLE|SCHEMA)\s+"public"/i.test(sql),
      ),
    ).toBe(true);
  });
});
