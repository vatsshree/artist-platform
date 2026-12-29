import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectDataSource } from "@nestjs/typeorm";
import { randomUUID } from "crypto";
import {
  DataSource,
  EntityManager,
  In,
  LessThanOrEqual,
  QueryFailedError,
} from "typeorm";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { BattleEntity } from "../battles/entities/battle.entity";
import {
  BattleParticipantStatus,
  BattleStatus,
} from "../battles/enums/battle.enums";
import { AiJudgingResultEntity, AiJudgingStatus } from "../submissions/entities/ai-judging-result.entity";
import { LiveArenaGateway } from "../livekit/live-arena.gateway";
import { LiveSessionEntity } from "../livekit/entities/live-session.entity";
import { CompetitionPhase, LiveSessionStatus } from "../livekit/live-session.enums";
import { LiveKitService } from "../livekit/livekit.service";
import {
  AudienceOutcome,
  AudienceVotingStatus,
  AudienceVoteScenario,
} from "./audience-voting.enums";
import { AudienceVoteEntity } from "./entities/audience-vote.entity";
import { AudienceVoteSimulationEntity } from "./entities/audience-vote-simulation.entity";
import { AudienceVotingSessionEntity } from "./entities/audience-voting-session.entity";
import { SimulateAudienceVotesDto } from "./dto/simulate-audience-votes.dto";

export const DEFAULT_AUDIENCE_VOTING_DURATION_SECONDS = 1 * 60;
export const MINIMUM_AUDIENCE_VOTES = 3;

export function resolveAudienceVotingDurationSeconds(
  nodeEnvironment: string | undefined,
  configuredDuration: string | undefined,
): number {
  if (nodeEnvironment !== "development" || configuredDuration === undefined) {
    return DEFAULT_AUDIENCE_VOTING_DURATION_SECONDS;
  }
  const duration = Number(configuredDuration);
  if (
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > DEFAULT_AUDIENCE_VOTING_DURATION_SECONDS
  ) {
    throw new Error(
      "AUDIENCE_VOTING_DURATION_SECONDS must be an integer from 1 to 600 in development",
    );
  }
  return duration;
}

export interface AudienceVoteCounts {
  artistAVotes: number;
  artistBVotes: number;
  totalValidVotes: number;
  artistAPercentage: number;
  artistBPercentage: number;
  outcome: AudienceOutcome;
}

export function calculateAudienceOutcome(
  artistAVotes: number,
  artistBVotes: number,
  votingHeld = true,
): AudienceVoteCounts {
  const totalValidVotes = artistAVotes + artistBVotes;
  const outcome = !votingHeld
    ? AudienceOutcome.NOT_HELD
    : totalValidVotes < MINIMUM_AUDIENCE_VOTES
      ? AudienceOutcome.INSUFFICIENT_VOTES
      : artistAVotes > artistBVotes
        ? AudienceOutcome.ARTIST_A_WINS
        : artistBVotes > artistAVotes
          ? AudienceOutcome.ARTIST_B_WINS
          : AudienceOutcome.TIE;
  return {
    artistAVotes,
    artistBVotes,
    totalValidVotes,
    artistAPercentage:
      totalValidVotes === 0
        ? 0
        : Math.round((artistAVotes / totalValidVotes) * 10_000) / 100,
    artistBPercentage:
      totalValidVotes === 0
        ? 0
        : Math.round((artistBVotes / totalValidVotes) * 10_000) / 100,
    outcome,
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === "23505"
  );
}

@Injectable()
export class AudienceVotingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AudienceVotingService.name);
  private readonly votingDurationSeconds: number;
  private cycle?: NodeJS.Timeout;
  private cycleRunning = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly liveKit: LiveKitService,
    private readonly gateway: LiveArenaGateway,
    private readonly config: ConfigService,
  ) {
    this.votingDurationSeconds = this.getVotingDurationSeconds();
  }

  onModuleInit(): void {
    this.cycle = setInterval(() => void this.runCycle(), 1000);
    void this.runCycle();
  }

  onModuleDestroy(): void {
    if (this.cycle) clearInterval(this.cycle);
  }

  async processBattle(battleId: string): Promise<void> {
    const pending = await this.dataSource
      .getRepository(AudienceVotingSessionEntity)
      .findOne({
        where: { battleId, status: AudienceVotingStatus.PENDING },
      });
    if (pending) await this.startPendingSession(pending.id);
  }

  async castVote(
    battleId: string,
    artistId: string,
    spectator: AuthenticatedArtist,
  ) {
    const initial = await this.getOpenSession(battleId);
    if ([initial.artistAId, initial.artistBId].includes(spectator.id)) {
      throw new ForbiddenException("Artists in this battle cannot vote");
    }
    if (artistId !== initial.artistAId && artistId !== initial.artistBId) {
      throw new BadRequestException(
        "Choose one of the two artists in this battle",
      );
    }
    const joinedArtist = await this.dataSource
      .getRepository(BattleParticipantEntity)
      .findOne({
        where: {
          battleId,
          userId: spectator.id,
          status: BattleParticipantStatus.JOINED,
        },
      });
    if (joinedArtist) {
      throw new ForbiddenException("Artists in this battle cannot vote");
    }

    const liveSession = await this.dataSource
      .getRepository(LiveSessionEntity)
      .findOne({
        where: { battleId, status: LiveSessionStatus.LIVE },
        order: { createdAt: "DESC" },
      });
    if (
      !liveSession ||
      !(await this.liveKit.isSpectatorConnected(
        liveSession.roomName,
        spectator.id,
      ))
    ) {
      throw new ForbiddenException(
        "Join this battle as a spectator before voting",
      );
    }

    let expired = false;
    try {
      const result = await this.dataSource.transaction(async (manager) => {
        const battle = await manager.getRepository(BattleEntity).findOne({
          where: { id: battleId },
          lock: { mode: "pessimistic_write" },
        });
        if (!battle) throw new NotFoundException("Battle not found");
        const sessions = manager.getRepository(AudienceVotingSessionEntity);
        const voting = await sessions.findOne({
          where: { battleId },
          lock: { mode: "pessimistic_write" },
        });
        if (
          battle.status !== BattleStatus.AUDIENCE_VOTING ||
          !voting ||
          voting.status !== AudienceVotingStatus.OPEN
        ) {
          throw new ConflictException("Audience voting is not open");
        }
        if (!voting.deadlineAt || voting.deadlineAt.getTime() <= Date.now()) {
          await this.closeVoting(manager, voting, new Date());
          expired = true;
          return null;
        }
        if (artistId !== voting.artistAId && artistId !== voting.artistBId) {
          throw new BadRequestException(
            "Choose one of the two artists in this battle",
          );
        }
        if ([voting.artistAId, voting.artistBId].includes(spectator.id)) {
          throw new ForbiddenException("Artists in this battle cannot vote");
        }

        const participant = await manager
          .getRepository(BattleParticipantEntity)
          .findOne({
            where: {
              battleId,
              userId: spectator.id,
              status: BattleParticipantStatus.JOINED,
            },
          });
        if (participant) {
          throw new ForbiddenException("Artists in this battle cannot vote");
        }
        const votes = manager.getRepository(AudienceVoteEntity);
        if (
          await votes.findOne({
            where: {
              battleId,
              spectatorId: spectator.id,
              isSimulated: false,
            },
          })
        ) {
          throw new ConflictException("You have already voted in this battle");
        }
        await votes.save(
          votes.create({
            battleId,
            spectatorId: spectator.id,
            artistId,
            isSimulated: false,
            simulationRunId: null,
            simulatedVoterId: null,
          }),
        );
        return { battleId, accepted: true as const };
      });
      if (expired) {
        await this.completeIfReady(battleId);
        throw new ConflictException("The audience voting deadline has passed");
      }
      this.gateway.emit("audience.vote.received", { battleId });
      return result;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException("You have already voted in this battle");
      }
      throw error;
    }
  }

  async getStatus(battleId: string, requester: AuthenticatedArtist) {
    const battle = await this.dataSource
      .getRepository(BattleEntity)
      .findOne({ where: { id: battleId } });
    if (!battle) throw new NotFoundException("Battle not found");
    const voting = await this.dataSource
      .getRepository(AudienceVotingSessionEntity)
      .findOne({ where: { battleId } });
    if (!voting) {
      return {
        battleId,
        status: "NOT_STARTED" as const,
        deadlineAt: null,
        remainingSeconds: null,
        serverTime: new Date().toISOString(),
        alreadyVoted: false,
        results: null,
      };
    }
    const participant = await this.dataSource
      .getRepository(BattleParticipantEntity)
      .findOne({
        where: {
          battleId,
          userId: requester.id,
          status: BattleParticipantStatus.JOINED,
        },
      });
    const isBattleArtist =
      requester.id === voting.artistAId ||
      requester.id === voting.artistBId ||
      Boolean(participant);
    const vote = isBattleArtist
      ? null
      : await this.dataSource.getRepository(AudienceVoteEntity).findOne({
        where: {
          battleId,
          spectatorId: requester.id,
          isSimulated: false,
        },
      });
    const now = new Date();
    const showResults =
      battle.status === BattleStatus.COMPLETED &&
      [AudienceVotingStatus.CLOSED, AudienceVotingStatus.NOT_HELD].includes(
        voting.status,
      );
    return {
      battleId,
      status: voting.status,
      deadlineAt: voting.deadlineAt?.toISOString() ?? null,
      remainingSeconds:
        voting.status === AudienceVotingStatus.OPEN && voting.deadlineAt
          ? Math.max(
            0,
            Math.ceil((voting.deadlineAt.getTime() - now.getTime()) / 1000),
          )
          : null,
      serverTime: now.toISOString(),
      alreadyVoted: Boolean(vote),
      results: showResults
        ? {
          artistAId: voting.artistAId,
          artistBId: voting.artistBId,
          artistAVotes: voting.artistAVotes,
          artistBVotes: voting.artistBVotes,
          artistAPercentage: Number(voting.artistAPercentage),
          artistBPercentage: Number(voting.artistBPercentage),
          totalValidVotes: voting.totalValidVotes,
          outcome: voting.outcome,
        }
        : null,
    };
  }

  async assertCanViewSubmittedArtwork(
    battleId: string,
    requester: AuthenticatedArtist,
  ): Promise<boolean> {
    const voting = await this.getOpenSession(battleId);
    if ([voting.artistAId, voting.artistBId].includes(requester.id)) {
      return false;
    }
    const participation = await this.dataSource
      .getRepository(BattleParticipantEntity)
      .findOne({
        where: {
          battleId,
          userId: requester.id,
          status: BattleParticipantStatus.JOINED,
        },
      });
    if (participation) return false;
    const session = await this.dataSource
      .getRepository(LiveSessionEntity)
      .findOne({
        where: { battleId, status: LiveSessionStatus.LIVE },
        order: { createdAt: "DESC" },
      });
    if (
      !session ||
      !(await this.liveKit.isSpectatorConnected(session.roomName, requester.id))
    ) {
      throw new ForbiddenException(
        "Join this battle as a spectator to view submitted artwork",
      );
    }
    return voting.status === AudienceVotingStatus.OPEN;
  }

  async completeIfReady(battleId: string): Promise<void> {
    const completed = await this.dataSource.transaction(async (manager) => {
      const battle = await manager.getRepository(BattleEntity).findOne({
        where: { id: battleId },
        lock: { mode: "pessimistic_write" },
      });
      if (
        !battle ||
        ![
          BattleStatus.READY_FOR_JUDGING,
          BattleStatus.AUDIENCE_VOTING,
        ].includes(battle.status)
      ) {
        return null;
      }
      const voting = await manager
        .getRepository(AudienceVotingSessionEntity)
        .findOne({
          where: { battleId },
          lock: { mode: "pessimistic_write" },
        });
      if (
        !voting ||
        ![AudienceVotingStatus.CLOSED, AudienceVotingStatus.NOT_HELD].includes(
          voting.status,
        ) ||
        !voting.outcome
      ) {
        return null;
      }
      const judging = await manager
        .getRepository(AiJudgingResultEntity)
        .findOne({ where: { battleId }, lock: { mode: "pessimistic_write" } });
      const isAiSucceeded =
        judging?.status === AiJudgingStatus.SUCCEEDED &&
        Boolean(judging.evaluationResult);
      const isAiTerminalFailed =
        judging?.status === AiJudgingStatus.FAILED &&
        Boolean(judging.failureReason);
      if (!isAiSucceeded && !isAiTerminalFailed) {
        return null;
      }

      const previousStatus = battle.status;
      battle.status = BattleStatus.COMPLETED;
      await manager.getRepository(BattleEntity).save(battle);
      const liveSession = await manager
        .getRepository(LiveSessionEntity)
        .findOne({
          where: { battleId },
          order: { createdAt: "DESC" },
          lock: { mode: "pessimistic_write" },
        });
      if (liveSession) {
        liveSession.competitionPhase = CompetitionPhase.COMPLETED;
        liveSession.status = LiveSessionStatus.ENDED;
        liveSession.endedAt ??= new Date();
        await manager.getRepository(LiveSessionEntity).save(liveSession);
      }
      return {
        battleId,
        previousStatus,
        sessionId: liveSession?.id ?? null,
        roomName: liveSession?.roomName ?? null,
      };
    });
    if (!completed) return;

    this.gateway.emit("battle.phase.changed", {
      battleId,
      phase: CompetitionPhase.COMPLETED,
    });
    this.gateway.emit("battle.status.changed", {
      battleId,
      previousStatus: completed.previousStatus,
      status: BattleStatus.COMPLETED,
    });
    this.gateway.emit("audience.voting.closed", { battleId });
    if (completed.roomName) {
      try {
        await this.liveKit.endRoom(completed.roomName);
      } catch (error) {
        this.logger.error(
          `Could not end LiveKit room for completed battle ${battleId}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
  }

  async runSimulation(
    battleId: string,
    input: SimulateAudienceVotesDto,
  ) {
    this.assertSimulatorEnabled();
    const session = await this.dataSource
      .getRepository(AudienceVotingSessionEntity)
      .findOne({ where: { battleId } });
    if (!session) {
      throw new ConflictException(
        "Both artists must submit artwork before voting can be simulated",
      );
    }
    if (session.status === AudienceVotingStatus.CLOSED) {
      throw new ConflictException(
        "Simulations are limited to battles that have not completed voting",
      );
    }
    const counts = calculateAudienceOutcome(
      input.artistAVotes,
      input.artistBVotes,
      input.scenario !== AudienceVoteScenario.NOT_HELD,
    );
    if (
      String(counts.outcome) !== input.scenario ||
      (input.scenario === AudienceVoteScenario.NOT_HELD &&
        (input.artistAVotes !== 0 || input.artistBVotes !== 0))
    ) {
      throw new BadRequestException(
        "The configured votes do not match the selected test scenario",
      );
    }

    const run = await this.dataSource.transaction(async (manager) => {
      const simulations = manager.getRepository(AudienceVoteSimulationEntity);
      const simulation = await simulations.save(
        simulations.create({
          battleId,
          scenario: input.scenario,
          artistAVotes: input.artistAVotes,
          artistBVotes: input.artistBVotes,
          totalValidVotes: counts.totalValidVotes,
          outcome: counts.outcome,
        }),
      );
      const votes = manager.getRepository(AudienceVoteEntity);
      const simulatedVotes = [
        ...Array.from({ length: input.artistAVotes }, () => session.artistAId),
        ...Array.from({ length: input.artistBVotes }, () => session.artistBId),
      ].map((artistId) =>
        votes.create({
          battleId,
          spectatorId: null,
          artistId,
          isSimulated: true,
          simulationRunId: simulation.id,
          simulatedVoterId: randomUUID(),
        }),
      );
      if (simulatedVotes.length) await votes.save(simulatedVotes);
      return simulation;
    });

    return {
      isSimulated: true,
      runId: run.id,
      scenario: input.scenario,
      artistAVotes: counts.artistAVotes,
      artistBVotes: counts.artistBVotes,
      artistAPercentage: counts.artistAPercentage,
      artistBPercentage: counts.artistBPercentage,
      totalValidVotes: counts.totalValidVotes,
      outcome: counts.outcome,
    };
  }

  private async runCycle(): Promise<void> {
    if (this.cycleRunning) return;
    this.cycleRunning = true;
    try {
      const sessions = this.dataSource.getRepository(AudienceVotingSessionEntity);
      const pending = await sessions.find({
        select: ["id"],
        where: { status: AudienceVotingStatus.PENDING },
        take: 100,
      });
      for (const session of pending) {
        try {
          await this.startPendingSession(session.id);
        } catch (error) {
          this.logger.error(
            `Could not start audience voting session ${session.id}; it will be retried`,
            error instanceof Error ? error.stack : undefined,
          );
        }
      }

      const expired = await sessions.find({
        select: ["id", "battleId"],
        where: {
          status: AudienceVotingStatus.OPEN,
          deadlineAt: LessThanOrEqual(new Date()),
        },
        take: 100,
      });
      for (const session of expired) {
        try {
          await this.closeExpiredSession(session.id);
          await this.completeIfReady(session.battleId);
        } catch (error) {
          this.logger.error(
            `Could not close expired audience voting session ${session.id}; it will be retried`,
            error instanceof Error ? error.stack : undefined,
          );
        }
      }

      const finalizableBattles = await sessions
        .createQueryBuilder("voting")
        .innerJoin(BattleEntity, "battle", "battle.id = voting.battleId")
        .innerJoin(
          AiJudgingResultEntity,
          "judging",
          "judging.battleId = voting.battleId",
        )
        .select("voting.battleId", "battleId")
        .where("voting.status IN (:...statuses)", {
          statuses: [AudienceVotingStatus.CLOSED, AudienceVotingStatus.NOT_HELD],
        })
        .andWhere("battle.status IN (:...battleStatuses)", {
          battleStatuses: [
            BattleStatus.READY_FOR_JUDGING,
            BattleStatus.AUDIENCE_VOTING,
          ],
        })
        .andWhere("judging.status = :judgingStatus", {
          judgingStatus: AiJudgingStatus.SUCCEEDED,
        })
        .orderBy("voting.updatedAt", "ASC")
        .take(100)
        .getRawMany<{ battleId: string }>();
      for (const { battleId } of finalizableBattles) {
        try {
          await this.completeIfReady(battleId);
        } catch (error) {
          this.logger.error(
            `Could not complete battle ${battleId}; it will be retried`,
            error instanceof Error ? error.stack : undefined,
          );
        }
      }
    } catch (error) {
      this.logger.error(
        "Could not process audience voting timers",
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.cycleRunning = false;
    }
  }

  private async startPendingSession(sessionId: string): Promise<void> {
    const voting = await this.dataSource
      .getRepository(AudienceVotingSessionEntity)
      .findOne({ where: { id: sessionId } });
    if (!voting || voting.status !== AudienceVotingStatus.PENDING) return;
    const liveSession = await this.dataSource
      .getRepository(LiveSessionEntity)
      .findOne({
        where: {
          battleId: voting.battleId,
          status: In([LiveSessionStatus.LIVE, LiveSessionStatus.ENDED]),
        },
        order: { createdAt: "DESC" },
      });
    const connectedSpectators = liveSession
      ? await this.liveKit.getConnectedSpectatorIds(liveSession.roomName, [
        voting.artistAId,
        voting.artistBId,
      ])
      : [];
    const openedAt = new Date();
    const started = await this.dataSource.transaction(async (manager) => {
      const battle = await manager.getRepository(BattleEntity).findOne({
        where: { id: voting.battleId },
        lock: { mode: "pessimistic_write" },
      });
      if (!battle) throw new NotFoundException("Battle not found");
      const sessions = manager.getRepository(AudienceVotingSessionEntity);
      const current = await sessions.findOne({
        where: { id: sessionId },
        lock: { mode: "pessimistic_write" },
      });
      if (
        !current ||
        current.status !== AudienceVotingStatus.PENDING ||
        battle.status !== BattleStatus.READY_FOR_JUDGING
      ) {
        return null;
      }

      current.connectedSpectatorsAtStart = connectedSpectators.length;
      if (connectedSpectators.length === 0) {
        const result = calculateAudienceOutcome(0, 0, false);
        Object.assign(current, result, {
          status: AudienceVotingStatus.NOT_HELD,
          closedAt: openedAt,
        });
        await sessions.save(current);
        return { battleId: battle.id, status: AudienceVotingStatus.NOT_HELD };
      }

      const previousStatus = battle.status;
      current.status = AudienceVotingStatus.OPEN;
      current.openedAt = openedAt;
      current.deadlineAt = new Date(
        openedAt.getTime() + this.votingDurationSeconds * 1000,
      );
      battle.status = BattleStatus.AUDIENCE_VOTING;
      await sessions.save(current);
      await manager.getRepository(BattleEntity).save(battle);
      const live = await manager.getRepository(LiveSessionEntity).findOne({
        where: { battleId: battle.id },
        order: { createdAt: "DESC" },
        lock: { mode: "pessimistic_write" },
      });
      if (live) {
        live.competitionPhase = CompetitionPhase.AUDIENCE_VOTING;
        await manager.getRepository(LiveSessionEntity).save(live);
      }
      return {
        battleId: battle.id,
        previousStatus,
        deadlineAt: current.deadlineAt.toISOString(),
        connectedSpectators: connectedSpectators.length,
        status: AudienceVotingStatus.OPEN,
      };
    });
    if (!started) return;
    if (started.status === AudienceVotingStatus.NOT_HELD) {
      this.gateway.emit("audience.voting.skipped", {
        battleId: started.battleId,
        reason: AudienceOutcome.NOT_HELD,
      });
      await this.completeIfReady(started.battleId);
      return;
    }
    this.gateway.emit("battle.phase.changed", {
      battleId: started.battleId,
      phase: CompetitionPhase.AUDIENCE_VOTING,
    });
    this.gateway.emit("battle.status.changed", {
      battleId: started.battleId,
      previousStatus: started.previousStatus,
      status: BattleStatus.AUDIENCE_VOTING,
    });
    this.gateway.emit("audience.voting.started", {
      battleId: started.battleId,
      deadlineAt: started.deadlineAt,
      connectedSpectators: started.connectedSpectators,
    });
  }

  private async closeExpiredSession(sessionId: string): Promise<void> {
    const result = await this.dataSource.transaction(async (manager) => {
      const sessions = manager.getRepository(AudienceVotingSessionEntity);
      const voting = await sessions.findOne({
        where: { id: sessionId },
        lock: { mode: "pessimistic_write" },
      });
      if (
        !voting ||
        voting.status !== AudienceVotingStatus.OPEN ||
        !voting.deadlineAt ||
        voting.deadlineAt.getTime() > Date.now()
      ) {
        return null;
      }
      await this.closeVoting(manager, voting, new Date());
      return { battleId: voting.battleId };
    });
    if (result) {
      this.gateway.emit("audience.voting.closed", { battleId: result.battleId });
    }
  }

  private async closeVoting(
    manager: EntityManager,
    voting: AudienceVotingSessionEntity,
    closedAt: Date,
  ): Promise<void> {
    const votes = manager.getRepository(AudienceVoteEntity);
    const artistAVotes = await votes.count({
      where: {
        battleId: voting.battleId,
        artistId: voting.artistAId,
        isSimulated: false,
      },
    });
    const artistBVotes = await votes.count({
      where: {
        battleId: voting.battleId,
        artistId: voting.artistBId,
        isSimulated: false,
      },
    });
    Object.assign(voting, calculateAudienceOutcome(artistAVotes, artistBVotes), {
      status: AudienceVotingStatus.CLOSED,
      closedAt,
    });
    await manager.getRepository(AudienceVotingSessionEntity).save(voting);
  }

  private async getOpenSession(
    battleId: string,
  ): Promise<AudienceVotingSessionEntity> {
    const voting = await this.dataSource
      .getRepository(AudienceVotingSessionEntity)
      .findOne({ where: { battleId } });
    if (!voting || voting.status !== AudienceVotingStatus.OPEN) {
      throw new ConflictException("Audience voting is not open");
    }
    return voting;
  }

  private getVotingDurationSeconds(): number {
    return resolveAudienceVotingDurationSeconds(
      this.config.get<string>("NODE_ENV"),
      this.config.get<string>("AUDIENCE_VOTING_DURATION_SECONDS"),
    );
  }

  private assertSimulatorEnabled(): void {
    if (
      this.config.get<string>("NODE_ENV") !== "development" ||
      this.config.get<string>("ENABLE_AUDIENCE_VOTE_SIMULATOR") !== "true" ||
      !this.config.get<string>("AUDIENCE_VOTE_SIMULATOR_KEY")
    ) {
      throw new NotFoundException();
    }
  }
}
