import {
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
import { Room, WebhookEvent } from "livekit-server-sdk";
import { randomUUID } from "crypto";
import { DataSource, In } from "typeorm";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import {
  assertNoOtherActiveBattle,
  lockArtistActiveBattleSlots,
} from "../battles/active-battle-participation";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { BattleEntity } from "../battles/entities/battle.entity";
import { ArtworkSubmissionEntity } from "../submissions/entities/artwork-submission.entity";
import {
  BattleParticipantRole,
  BattleParticipantStatus,
  BattleStatus,
} from "../battles/enums/battle.enums";
import {
  getMaxCompetitionDurationMinutes,
  getSubmissionDurationMinutes,
} from "../config/competition.configuration";
import { LiveArenaGateway } from "./live-arena.gateway";
import { LiveSessionEntity } from "./entities/live-session.entity";
import {
  CompetitionPhase,
  LiveSessionStatus,
  SpectatorReaction,
} from "./live-session.enums";
import { LiveKitService } from "./livekit.service";

const activeSessionStatuses = [
  LiveSessionStatus.STARTING,
  LiveSessionStatus.LIVE,
  LiveSessionStatus.ENDING,
];

const userIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class LiveSessionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LiveSessionsService.name);
  private readonly maxCompetitionDurationMinutes: number;
  private readonly submissionDurationMinutes: number;
  private timer?: NodeJS.Timeout;
  private timerCycleRunning = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly liveKit: LiveKitService,
    private readonly gateway: LiveArenaGateway,
    config: ConfigService,
  ) {
    this.maxCompetitionDurationMinutes =
      getMaxCompetitionDurationMinutes(config);
    this.submissionDurationMinutes = getSubmissionDurationMinutes(config);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.runTimerCycle();
    }, 1000);
    void this.runTimerCycle();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  async start(battleId: string, artist: AuthenticatedArtist) {
    const initialization = await this.dataSource.transaction(async (manager) => {
      const battles = manager.getRepository(BattleEntity);
      const participants = manager.getRepository(BattleParticipantEntity);
      const sessions = manager.getRepository(LiveSessionEntity);
      const battle = await battles.findOne({
        where: { id: battleId },
        lock: { mode: "pessimistic_write" },
      });

      if (!battle) {
        throw new NotFoundException("Battle not found");
      }
      if (
        battle.status !== BattleStatus.ACCEPTED &&
        battle.status !== BattleStatus.LIVE
      ) {
        throw new ConflictException("Only an accepted battle can be started");
      }

      const joinedArtists = await participants.find({
        where: {
          battleId,
          status: BattleParticipantStatus.JOINED,
        },
      });
      const creators = joinedArtists.filter(
        (participant) => participant.role === BattleParticipantRole.CREATOR,
      );
      const opponents = joinedArtists.filter(
        (participant) => participant.role === BattleParticipantRole.OPPONENT,
      );

      if (
        creators.length !== 1 ||
        creators[0].userId !== battle.creatorUserId ||
        opponents.length !== 1 ||
        opponents[0].userId === creators[0].userId
      ) {
        throw new ConflictException(
          "Both the creator and opponent must be joined before starting",
        );
      }
      const creator = creators[0];
      const opponent = opponents[0];
      if (artist.id !== creator.userId && artist.id !== opponent.userId) {
        throw new ForbiddenException("Only a joined artist can start the battle");
      }

      await lockArtistActiveBattleSlots(manager, [
        creator.userId,
        opponent.userId,
      ]);
      await assertNoOtherActiveBattle(manager, creator.userId, battleId);
      await assertNoOtherActiveBattle(manager, opponent.userId, battleId);

      const activeSession = await sessions.findOne({
        where: { battleId, status: In(activeSessionStatuses) },
        lock: { mode: "pessimistic_write" },
      });
      if (activeSession) {
        if (
          activeSession.status === LiveSessionStatus.LIVE &&
          battle.status === BattleStatus.LIVE
        ) {
          return { session: activeSession, createRoom: false };
        }
        throw new ConflictException("The live session is already starting or ending");
      }

      if (battle.status !== BattleStatus.ACCEPTED) {
        throw new ConflictException("Only an accepted battle can be started");
      }

      const session = sessions.create({
        battleId,
        roomName: `artist-arena-${battleId}-${randomUUID()}`,
        status: LiveSessionStatus.STARTING,
        competitionPhase: CompetitionPhase.WAITING_FOR_READY,
        creatorReadyAt: null,
        opponentReadyAt: null,
        competitionDurationMinutes: null,
        submissionDurationMinutes: null,
        competitionStartedAt: null,
        competitionEndsAt: null,
        submissionStartedAt: null,
        submissionDeadlineAt: null,
        startedAt: null,
        endedAt: null,
      });
      await sessions.save(session);
      return { session, createRoom: true };
    });

    if (!initialization.createRoom) {
      return this.toSessionResponse(initialization.session);
    }

    let startedSession: LiveSessionEntity;
    try {
      await this.liveKit.createRoom(initialization.session.roomName, battleId);
      startedSession = await this.dataSource.transaction(async (manager) => {
        const battles = manager.getRepository(BattleEntity);
        const sessions = manager.getRepository(LiveSessionEntity);
        const battle = await battles.findOne({
          where: { id: battleId },
          lock: { mode: "pessimistic_write" },
        });
        const currentSession = await sessions.findOne({
          where: { id: initialization.session.id },
          lock: { mode: "pessimistic_write" },
        });

        if (
          !battle ||
          battle.status !== BattleStatus.ACCEPTED ||
          !currentSession ||
          currentSession.status !== LiveSessionStatus.STARTING
        ) {
          throw new ConflictException("Battle changed while its room was starting");
        }

        currentSession.status = LiveSessionStatus.LIVE;
        currentSession.startedAt = new Date();
        battle.status = BattleStatus.LIVE;
        await sessions.save(currentSession);
        await battles.save(battle);
        return currentSession;
      });
    } catch (error) {
      try {
        await this.liveKit.endRoom(initialization.session.roomName);
      } catch (cleanupError) {
        this.logger.error(
          `Could not clean up LiveKit room for battle ${battleId}`,
          cleanupError instanceof Error ? cleanupError.stack : undefined,
        );
      }
      try {
        await this.failStartingSession(initialization.session.id);
      } catch (stateError) {
        this.logger.error(
          `Could not mark live session ${initialization.session.id} as failed`,
          stateError instanceof Error ? stateError.stack : undefined,
        );
      }
      throw error;
    }

    this.gateway.emit("live_session.started", {
      battleId,
      sessionId: startedSession.id,
      roomName: startedSession.roomName,
      startedAt: startedSession.startedAt?.toISOString() ?? null,
      phase: startedSession.competitionPhase,
    });
    return this.toSessionResponse(startedSession);
  }

  async listLivePublicBattles() {
    const battles = await this.dataSource.getRepository(BattleEntity).find({
      where: {
        status: In([
          BattleStatus.LIVE,
          BattleStatus.SUBMISSION,
          BattleStatus.READY_FOR_JUDGING,
          BattleStatus.AUDIENCE_VOTING,
        ]),
      },
      order: { updatedAt: "DESC" },
      take: 100,
    });
    if (battles.length === 0) {
      return [];
    }

    const sessions = await this.dataSource
      .getRepository(LiveSessionEntity)
      .find({
        where: {
          battleId: In(battles.map((battle) => battle.id)),
          status: LiveSessionStatus.LIVE,
        },
      });
    const sessionsByBattleId = new Map(
      sessions.map((session) => [session.battleId, session]),
    );

    return battles
      .filter((battle) => sessionsByBattleId.has(battle.id))
      .map((battle) => ({
        ...battle,
        liveSession: this.toSessionResponse(sessionsByBattleId.get(battle.id)!),
        competitionState: this.toCompetitionState(
          battle,
          sessionsByBattleId.get(battle.id)!,
          new Date(),
        ),
      }));
  }

  async getSession(battleId: string): Promise<{
    session: ReturnType<LiveSessionsService["toSessionResponse"]>;
    room: Room | null;
  }> {
    const session = await this.dataSource
      .getRepository(LiveSessionEntity)
      .findOne({ where: { battleId }, order: { createdAt: "DESC" } });

    if (!session) {
      throw new NotFoundException("Live session not found");
    }

    return {
      session: this.toSessionResponse(session),
      room:
        session.status === LiveSessionStatus.LIVE
          ? await this.liveKit.getRoom(session.roomName)
          : null,
    };
  }

  async getArtistToken(battleId: string, artist: AuthenticatedArtist) {
    const { battle, session, participation } =
      await this.dataSource.transaction(async (manager) => {
        await lockArtistActiveBattleSlots(manager, [artist.id]);
        const battle = await manager
          .getRepository(BattleEntity)
          .findOne({ where: { id: battleId } });
        if (!battle) {
          throw new NotFoundException("Battle not found");
        }
        if (!this.isStreamingBattleStatus(battle.status)) {
          throw new ConflictException("Battle does not have a live session");
        }

        const session = await manager
          .getRepository(LiveSessionEntity)
          .findOne({ where: { battleId, status: LiveSessionStatus.LIVE } });
        if (!session) {
          throw new NotFoundException("Live session not found");
        }

        const participation = await manager
          .getRepository(BattleParticipantEntity)
          .findOne({
            where: {
              battleId,
              userId: artist.id,
              status: BattleParticipantStatus.JOINED,
            },
          });
        if (!participation) {
          throw new ForbiddenException("Only joined artists can enter this room");
        }

        await assertNoOtherActiveBattle(manager, artist.id, battleId);
        return { battle, session, participation };
      });

    const credentials = await this.liveKit.createArtistToken(
      session.roomName,
      artist.id,
      participation.role,
      battle.id,
    );
    return {
      ...credentials,
      serverUrl: this.liveKit.getClientUrl(),
      battleId: battle.id,
      sessionId: session.id,
      role: participation.role,
    };
  }

  async getSpectatorToken(battleId: string, artist: AuthenticatedArtist) {
    const { battle, session } = await this.findLiveBattleAndSession(battleId);
    const identity = `spectator-${artist.id}-${randomUUID()}`;
    const credentials = await this.liveKit.createSpectatorToken(
      session.roomName,
      identity,
      battle.id,
    );

    return {
      ...credentials,
      serverUrl: this.liveKit.getClientUrl(),
      battleId: battle.id,
      sessionId: session.id,
      role: "SPECTATOR",
    };
  }

  async react(
    battleId: string,
    artist: AuthenticatedArtist,
    reaction: SpectatorReaction,
  ): Promise<{
    battleId: string;
    sessionId: string;
    reaction: SpectatorReaction;
    reactionId: string;
    sentAt: string;
  }> {
    const { session } = await this.findLiveBattleAndSession(battleId);
    const participation = await this.dataSource
      .getRepository(BattleParticipantEntity)
      .findOne({
        where: {
          battleId,
          userId: artist.id,
          status: BattleParticipantStatus.JOINED,
        },
      });
    if (participation) {
      throw new ForbiddenException("Artists cannot send spectator reactions");
    }

    if (
      !(await this.liveKit.isSpectatorConnected(session.roomName, artist.id))
    ) {
      throw new ForbiddenException(
        "Join the live battle as a spectator before reacting",
      );
    }

    const event = {
      battleId,
      sessionId: session.id,
      reaction,
      reactionId: randomUUID(),
      sentAt: new Date().toISOString(),
    };
    this.gateway.emit("battle.reaction", event);
    return event;
  }

  async markReady(battleId: string, artist: AuthenticatedArtist) {
    const result = await this.dataSource.transaction(async (manager) => {
      const battles = manager.getRepository(BattleEntity);
      const participants = manager.getRepository(BattleParticipantEntity);
      const sessions = manager.getRepository(LiveSessionEntity);
      const battle = await battles.findOne({
        where: { id: battleId },
        lock: { mode: "pessimistic_write" },
      });
      if (!battle) {
        throw new NotFoundException("Battle not found");
      }

      const participation = await participants.findOne({
        where: {
          battleId,
          userId: artist.id,
          status: BattleParticipantStatus.JOINED,
        },
      });
      if (!participation) {
        throw new ForbiddenException("Only a joined artist can mark ready");
      }

      const session = await sessions.findOne({
        where: { battleId, status: LiveSessionStatus.LIVE },
        lock: { mode: "pessimistic_write" },
      });
      if (!session) {
        throw new NotFoundException("Live session not found");
      }
      if (!this.isStreamingBattleStatus(battle.status)) {
        throw new ConflictException("Battle is not in an active live session");
      }

      if (session.competitionPhase !== CompetitionPhase.WAITING_FOR_READY) {
        return {
          battle,
          session,
          role: participation.role,
          readyChanged: false,
          competitionStarted: false,
        };
      }

      const now = new Date();
      const readinessField =
        participation.role === BattleParticipantRole.CREATOR
          ? "creatorReadyAt"
          : "opponentReadyAt";
      const readyChanged = session[readinessField] === null;
      if (readyChanged) {
        session[readinessField] = now;
      }

      let competitionStarted = false;
      if (session.creatorReadyAt && session.opponentReadyAt) {
        const durationMinutes = Math.min(
          battle.durationMinutes,
          this.maxCompetitionDurationMinutes,
        );
        session.competitionPhase = CompetitionPhase.COMPETITION;
        session.competitionDurationMinutes = durationMinutes;
        session.submissionDurationMinutes = this.submissionDurationMinutes;
        session.competitionStartedAt = now;
        session.competitionEndsAt = new Date(
          now.getTime() + durationMinutes * 60_000,
        );
        competitionStarted = true;
      }

      await sessions.save(session);
      return {
        battle,
        session,
        role: participation.role,
        readyChanged,
        competitionStarted,
      };
    });

    const state = this.toCompetitionState(
      result.battle,
      result.session,
      new Date(),
    );
    if (result.readyChanged) {
      this.gateway.emit("artist.ready_changed", {
        battleId,
        userId: artist.id,
        role: result.role,
        ready: true,
        readiness: state.readiness,
        phase: state.phase,
      });
    }
    if (result.competitionStarted) {
      this.gateway.emit("battle.phase.changed", {
        battleId,
        phase: state.phase,
        status: state.status,
      });
      this.gateway.emit("battle.started", {
        battleId,
        sessionId: result.session.id,
        startedAt: state.competitionStartedAt,
        endsAt: state.competitionEndsAt,
        durationMinutes: state.durationMinutes,
      });
      this.gateway.emit("competition.timer.updated", state);
    }
    return state;
  }

  async getCompetitionState(battleId: string) {
    const battle = await this.dataSource
      .getRepository(BattleEntity)
      .findOne({ where: { id: battleId } });
    if (!battle) {
      throw new NotFoundException("Battle not found");
    }

    const session = await this.dataSource
      .getRepository(LiveSessionEntity)
      .findOne({ where: { battleId }, order: { createdAt: "DESC" } });
    if (!session) {
      return this.toCompetitionState(battle, null, new Date());
    }

    const result = await this.advanceExpiredSession(session.id);
    return (
      result?.state ??
      this.toCompetitionState(battle, session, new Date())
    );
  }

  async handleWebhook(event: WebhookEvent): Promise<void> {
    const roomName = event.room?.name;
    if (!roomName) {
      return;
    }

    if (event.event === "room_finished") {
      const session = await this.dataSource
        .getRepository(LiveSessionEntity)
        .findOne({
          where: {
            roomName,
            status: In([
              LiveSessionStatus.LIVE,
              LiveSessionStatus.ENDED,
              LiveSessionStatus.ENDING,
            ]),
          },
        });
      if (session) {
        await this.finishSession(session.id);
      }
      return;
    }

    const isJoined = event.event === "participant_joined";
    const isDisconnected =
      event.event === "participant_left" ||
      event.event === "participant_connection_aborted";
    const identity = event.participant?.identity;
    if ((!isJoined && !isDisconnected) || !identity || !userIdPattern.test(identity)) {
      return;
    }

    const session = await this.dataSource
      .getRepository(LiveSessionEntity)
      .findOne({ where: { roomName, status: LiveSessionStatus.LIVE } });
    if (!session) {
      return;
    }

    const participation = await this.dataSource
      .getRepository(BattleParticipantEntity)
      .findOne({
        where: {
          battleId: session.battleId,
          userId: identity,
          status: BattleParticipantStatus.JOINED,
        },
      });
    if (!participation) {
      return;
    }

    this.gateway.emit(isJoined ? "artist.joined" : "artist.disconnected", {
      battleId: session.battleId,
      sessionId: session.id,
      userId: identity,
      role: participation.role,
    });
  }

  private async runTimerCycle(): Promise<void> {
    if (this.timerCycleRunning) {
      return;
    }

    this.timerCycleRunning = true;
    try {
      const activeSessions = await this.dataSource
        .getRepository(LiveSessionEntity)
        .find({
          select: ["id"],
          where: {
            status: In([LiveSessionStatus.LIVE, LiveSessionStatus.ENDED]),
            competitionPhase: In([
              CompetitionPhase.COMPETITION,
              CompetitionPhase.SUBMISSION,
            ]),
          },
        });

      for (const activeSession of activeSessions) {
        try {
          const result = await this.advanceExpiredSession(activeSession.id);
          if (!result) {
            continue;
          }
          if (result.state.phase === CompetitionPhase.COMPETITION) {
            this.gateway.emit("competition.timer.updated", result.state);
          } else if (result.state.phase === CompetitionPhase.SUBMISSION) {
            this.gateway.emit("submission.timer.updated", result.state);
          }
        } catch (error) {
          this.logger.error(
            `Could not advance competition timers for session ${activeSession.id}`,
            error instanceof Error ? error.stack : undefined,
          );
        }
      }
    } catch (error) {
      this.logger.error(
        "Could not load active competition timers",
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.timerCycleRunning = false;
    }
  }

  private async advanceExpiredSession(sessionId: string): Promise<{
    state: ReturnType<LiveSessionsService["toCompetitionState"]>;
  } | null> {
    const result = await this.dataSource.transaction(async (manager) => {
      const sessions = manager.getRepository(LiveSessionEntity);
      const battles = manager.getRepository(BattleEntity);
      const currentSession = await sessions.findOne({
        where: {
          id: sessionId,
          status: In([LiveSessionStatus.LIVE, LiveSessionStatus.ENDED]),
        },
      });
      if (!currentSession) {
        return null;
      }

      const battle = await battles.findOne({
        where: { id: currentSession.battleId },
        lock: { mode: "pessimistic_write" },
      });
      if (!battle) {
        throw new NotFoundException("Battle not found");
      }

      const session = await sessions.findOne({
        where: {
          id: sessionId,
          status: In([LiveSessionStatus.LIVE, LiveSessionStatus.ENDED]),
        },
        lock: { mode: "pessimistic_write" },
      });
      if (!session) {
        return null;
      }

      const events: { name: string; payload: Record<string, unknown> }[] = [];
      const now = new Date();
      let sessionChanged = false;
      let battleChanged = false;
      let roomNameToEnd: string | null = null;

      if (
        session.competitionPhase === CompetitionPhase.COMPETITION &&
        session.competitionEndsAt &&
        session.competitionEndsAt.getTime() <= now.getTime() &&
        battle.status === BattleStatus.LIVE
      ) {
        const previousStatus = battle.status;
        session.competitionPhase = CompetitionPhase.SUBMISSION;
        session.submissionStartedAt = session.competitionEndsAt;
        const submissionDuration =
          session.submissionDurationMinutes ??
          this.submissionDurationMinutes;
        session.submissionDurationMinutes = submissionDuration;
        session.submissionDeadlineAt = new Date(
          session.submissionStartedAt.getTime() +
            submissionDuration * 60_000,
        );
        battle.status = BattleStatus.SUBMISSION;
        sessionChanged = true;
        battleChanged = true;
        events.push(
          {
            name: "competition.time.expired",
            payload: {
              battleId: battle.id,
              sessionId: session.id,
              expiredAt: session.competitionEndsAt.toISOString(),
            },
          },
          {
            name: "submission.started",
            payload: {
              battleId: battle.id,
              sessionId: session.id,
              startedAt: session.submissionStartedAt.toISOString(),
              deadlineAt: session.submissionDeadlineAt.toISOString(),
              durationMinutes: submissionDuration,
            },
          },
          {
            name: "battle.phase.changed",
            payload: {
              battleId: battle.id,
              phase: session.competitionPhase,
            },
          },
          {
            name: "battle.status.changed",
            payload: {
              battleId: battle.id,
              previousStatus,
              status: battle.status,
            },
          },
        );
      }

      if (
        session.competitionPhase === CompetitionPhase.SUBMISSION &&
        session.submissionDeadlineAt &&
        session.submissionDeadlineAt.getTime() <= now.getTime() &&
        battle.status === BattleStatus.SUBMISSION
      ) {
        const previousStatus = battle.status;
        const submissions = await manager
          .getRepository(ArtworkSubmissionEntity)
          .find({ where: { battleId: battle.id } });
        const joinedParticipants = await manager
          .getRepository(BattleParticipantEntity)
          .find({
            where: {
              battleId: battle.id,
              status: BattleParticipantStatus.JOINED,
            },
          });

        const joinedArtistIds = new Set(
          joinedParticipants.map((participant) => participant.userId),
        );
        const submittedArtistIds = new Set(
          submissions.map((submission) => submission.artistId),
        );
        const bothSubmitted =
          submissions.length === 2 &&
          joinedArtistIds.size === 2 &&
          submittedArtistIds.size === 2 &&
          [...joinedArtistIds].every((id) => submittedArtistIds.has(id));

        if (bothSubmitted) {
          session.competitionPhase = CompetitionPhase.READY_FOR_JUDGING;
          battle.status = BattleStatus.READY_FOR_JUDGING;
          sessionChanged = true;
          battleChanged = true;
          events.push(
            {
              name: "submission.deadline.expired",
              payload: {
                battleId: battle.id,
                sessionId: session.id,
                deadlineAt: session.submissionDeadlineAt.toISOString(),
              },
            },
            {
              name: "battle.phase.changed",
              payload: {
                battleId: battle.id,
                phase: session.competitionPhase,
              },
            },
            {
              name: "battle.status.changed",
              payload: {
                battleId: battle.id,
                previousStatus,
                status: battle.status,
              },
            },
          );
        } else {
          battle.status = BattleStatus.CANCELLED;
          session.status = LiveSessionStatus.ENDED;
          session.endedAt = now;
          session.competitionPhase = CompetitionPhase.COMPLETED;
          sessionChanged = true;
          battleChanged = true;
          roomNameToEnd = session.roomName;
          events.push(
            {
              name: "battle.phase.changed",
              payload: {
                battleId: battle.id,
                phase: CompetitionPhase.COMPLETED,
              },
            },
            {
              name: "battle.status.changed",
              payload: {
                battleId: battle.id,
                previousStatus,
                status: BattleStatus.CANCELLED,
              },
            },
            {
              name: "live_session.ended",
              payload: {
                battleId: battle.id,
                sessionId: session.id,
                endedAt: now.toISOString(),
              },
            },
          );
        }
      }

      if (sessionChanged) {
        await sessions.save(session);
      }
      if (battleChanged) {
        await battles.save(battle);
      }

      return {
        state: this.toCompetitionState(battle, session, now),
        events,
        roomNameToEnd,
      };
    });

    if (!result) {
      return null;
    }
    for (const event of result.events) {
      this.gateway.emit(event.name, event.payload);
    }
    if (result.roomNameToEnd) {
      try {
        await this.liveKit.endRoom(result.roomNameToEnd);
      } catch (error) {
        this.logger.error(
          `Could not end LiveKit room ${result.roomNameToEnd} after submission deadline cancel`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
    return { state: result.state };
  }

  private toCompetitionState(
    battle: BattleEntity,
    session: LiveSessionEntity | null,
    now: Date,
  ) {
    const phase = session?.competitionPhase ?? "WAITING_FOR_LIVE_SESSION";
    const competitionRemainingSeconds =
      phase === CompetitionPhase.COMPETITION && session?.competitionEndsAt
        ? Math.max(
            0,
            Math.ceil((session.competitionEndsAt.getTime() - now.getTime()) / 1000),
          )
        : null;
    const submissionRemainingSeconds =
      phase === CompetitionPhase.SUBMISSION && session?.submissionDeadlineAt
        ? Math.max(
            0,
            Math.ceil(
              (session.submissionDeadlineAt.getTime() - now.getTime()) / 1000,
            ),
          )
        : null;

    return {
      battleId: battle.id,
      status: battle.status,
      phase,
      topic: battle.description,
      durationMinutes: session?.competitionDurationMinutes ?? null,
      submissionDurationMinutes: session?.submissionDurationMinutes ?? null,
      readiness: {
        creator: Boolean(session?.creatorReadyAt),
        opponent: Boolean(session?.opponentReadyAt),
        creatorReadyAt: session?.creatorReadyAt?.toISOString() ?? null,
        opponentReadyAt: session?.opponentReadyAt?.toISOString() ?? null,
      },
      competitionStartedAt:
        session?.competitionStartedAt?.toISOString() ?? null,
      competitionEndsAt: session?.competitionEndsAt?.toISOString() ?? null,
      competitionRemainingSeconds,
      submissionStartedAt: session?.submissionStartedAt?.toISOString() ?? null,
      submissionDeadlineAt: session?.submissionDeadlineAt?.toISOString() ?? null,
      submissionRemainingSeconds,
      sessionId: session?.id ?? null,
      serverTime: now.toISOString(),
    };
  }

  private async findLiveBattleAndSession(battleId: string) {
    const battle = await this.dataSource
      .getRepository(BattleEntity)
      .findOne({ where: { id: battleId } });
    if (!battle) {
      throw new NotFoundException("Battle not found");
    }
    if (!this.isStreamingBattleStatus(battle.status)) {
      throw new ConflictException("Battle does not have a live session");
    }

    const session = await this.dataSource
      .getRepository(LiveSessionEntity)
      .findOne({ where: { battleId, status: LiveSessionStatus.LIVE } });
    if (!session) {
      throw new NotFoundException("Live session not found");
    }

    return { battle, session };
  }

  private async failStartingSession(sessionId: string): Promise<void> {
    await this.dataSource.getRepository(LiveSessionEntity).update(
      { id: sessionId, status: LiveSessionStatus.STARTING },
      { status: LiveSessionStatus.FAILED },
    );
  }

  private async finishSession(sessionId: string): Promise<void> {
    const ended = await this.dataSource.transaction(async (manager) => {
      const sessions = manager.getRepository(LiveSessionEntity);
      const battles = manager.getRepository(BattleEntity);
      const currentSession = await sessions.findOne({
        where: { id: sessionId },
      });

      if (!currentSession || currentSession.status === LiveSessionStatus.ENDED) {
        return null;
      }

      const battle = await battles.findOne({
        where: { id: currentSession.battleId },
        lock: { mode: "pessimistic_write" },
      });
      if (!battle) {
        throw new NotFoundException("Battle not found");
      }

      const session = await sessions.findOne({
        where: { id: sessionId },
        lock: { mode: "pessimistic_write" },
      });
      if (!session || session.status === LiveSessionStatus.ENDED) {
        return null;
      }

      session.status = LiveSessionStatus.ENDED;
      session.endedAt = new Date();
      await sessions.save(session);
      return { session, battleId: battle.id };
    });

    if (ended) {
      this.gateway.emit("live_session.ended", {
        battleId: ended.battleId,
        sessionId: ended.session.id,
        endedAt: ended.session.endedAt?.toISOString() ?? null,
      });
    }
  }

  private toSessionResponse(session: LiveSessionEntity) {
    return {
      sessionId: session.id,
      battleId: session.battleId,
      roomName: session.roomName,
      status: session.status,
      competitionPhase: session.competitionPhase,
      creatorReadyAt: session.creatorReadyAt,
      opponentReadyAt: session.opponentReadyAt,
      competitionDurationMinutes: session.competitionDurationMinutes,
      submissionDurationMinutes: session.submissionDurationMinutes,
      startedAt: session.startedAt,
      competitionStartedAt: session.competitionStartedAt,
      competitionEndsAt: session.competitionEndsAt,
      submissionStartedAt: session.submissionStartedAt,
      submissionDeadlineAt: session.submissionDeadlineAt,
      endedAt: session.endedAt,
      createdAt: session.createdAt,
    };
  }

  private isStreamingBattleStatus(status: BattleStatus): boolean {
    return [
      BattleStatus.LIVE,
      BattleStatus.SUBMISSION,
      BattleStatus.READY_FOR_JUDGING,
      BattleStatus.AUDIENCE_VOTING,
    ].includes(status);
  }
}
