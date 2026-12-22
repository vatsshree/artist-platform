import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectDataSource } from "@nestjs/typeorm";
import { randomUUID } from "crypto";
import { DataSource, EntityManager, QueryFailedError } from "typeorm";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { BattleEntity } from "../battles/entities/battle.entity";
import {
  BattleParticipantStatus,
  BattleStatus,
} from "../battles/enums/battle.enums";
import { LiveArenaGateway } from "../livekit/live-arena.gateway";
import { LiveSessionEntity } from "../livekit/entities/live-session.entity";
import {
  CompetitionPhase,
  LiveSessionStatus,
} from "../livekit/live-session.enums";
import { LiveSessionsService } from "../livekit/live-sessions.service";
import { AudienceVotingStatus } from "../voting/audience-voting.enums";
import { AudienceVotingSessionEntity } from "../voting/entities/audience-voting-session.entity";
import { AudienceVotingService } from "../voting/audience-voting.service";
import {
  AiJudgingResultEntity,
  AiJudgingStatus,
} from "./entities/ai-judging-result.entity";
import { ArtworkSubmissionEntity } from "./entities/artwork-submission.entity";

const sharp: typeof import("sharp").default = require("sharp");

export const MAX_ARTWORK_FILE_BYTES = 10 * 1024 * 1024;
export const ARTWORK_STORAGE_BUCKET = "live-arena-submissions";
const SIGNED_URL_TTL_SECONDS = 300;
const MAX_PERMANENT_ARTWORK_BYTES = 2 * 1024 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getAllowedMimeTypes(value: unknown): string[] | undefined {
  if (!isRecord(value) || !Array.isArray(value.allowed_mime_types)) {
    return undefined;
  }
  return value.allowed_mime_types.filter(
    (type): type is string => typeof type === "string",
  );
}

@Injectable()
export class ArtworkSubmissionsService {
  private readonly logger = new Logger(ArtworkSubmissionsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly liveSessions: LiveSessionsService,
    private readonly gateway: LiveArenaGateway,
    private readonly audienceVoting: AudienceVotingService,
  ) {}

  async submit(
    battleId: string,
    artist: AuthenticatedArtist,
    file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException("Choose a PNG artwork file to submit");
    }
    this.validatePng(file);
    await this.assertJoinedArtist(battleId, artist.id);
    await this.assertSubmissionWindowOpen(battleId);

    await this.ensurePrivateBucket();
    const storagePath = `${battleId}/${artist.id}/${randomUUID()}.png`;
    await this.uploadObject(storagePath, file.buffer);

    let result: Awaited<ReturnType<ArtworkSubmissionsService["saveSubmission"]>>;
    try {
      result = await this.saveSubmission(battleId, artist.id, storagePath);
    } catch (error) {
      await this.removeUncommittedObject(storagePath, error);
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === "23505"
      ) {
        throw new ConflictException(
          "You have already submitted final artwork for this battle",
        );
      }
      throw error;
    }

    if (result.expired) {
      await this.removeUncommittedObject(
        storagePath,
        new ConflictException("The submission deadline has passed"),
      );
      this.emitDeadlineTransition(result.battleId, result.sessionId, result.deadlineAt);
      throw new ConflictException(
        "The submission deadline has passed; this battle is ready for judging",
      );
    }

    this.gateway.emit("submission.received", {
      battleId,
      artistId: artist.id,
      role: result.role,
      submittedAt: result.submittedAt.toISOString(),
      submissionsCount: result.submissionsCount,
      readyForJudging: result.readyForJudging,
    });
    if (result.readyForJudging) {
      this.gateway.emit("battle.phase.changed", {
        battleId,
        phase: CompetitionPhase.READY_FOR_JUDGING,
        status: BattleStatus.READY_FOR_JUDGING,
      });
      this.gateway.emit("battle.status.changed", {
        battleId,
        previousStatus: BattleStatus.SUBMISSION,
        status: BattleStatus.READY_FOR_JUDGING,
      });
    }

    return {
      battleId,
      artistId: artist.id,
      role: result.role,
      submittedAt: result.submittedAt.toISOString(),
      submissionsCount: result.submissionsCount,
      readyForJudging: result.readyForJudging,
      status: result.readyForJudging
        ? BattleStatus.READY_FOR_JUDGING
        : BattleStatus.SUBMISSION,
    };
  }

  async getStatus(battleId: string, artist: AuthenticatedArtist) {
    await this.assertJoinedArtist(battleId, artist.id);
    const competition = await this.liveSessions.getCompetitionState(battleId);
    const participants = await this.dataSource
      .getRepository(BattleParticipantEntity)
      .find({
        where: {
          battleId,
          status: BattleParticipantStatus.JOINED,
        },
      });
    const submissions = await this.dataSource
      .getRepository(ArtworkSubmissionEntity)
      .find({ where: { battleId } });
    const byArtist = new Map(
      submissions.map((submission) => [submission.artistId, submission]),
    );

    return {
      battleId,
      status: competition.status,
      phase: competition.phase,
      deadlineAt: competition.submissionDeadlineAt,
      remainingSeconds: competition.submissionRemainingSeconds,
      serverTime: competition.serverTime,
      readyForJudging:
        competition.status === BattleStatus.READY_FOR_JUDGING ||
        competition.status === BattleStatus.AUDIENCE_VOTING,
      submissions: participants.map((participant) => {
        const submission = byArtist.get(participant.userId);
        return {
          artistId: participant.userId,
          role: participant.role,
          submitted: Boolean(submission),
          submittedAt: submission?.submittedAt.toISOString() ?? null,
        };
      }),
    };
  }

  async assertCanViewJudgingStatus(
    battleId: string,
    requester: AuthenticatedArtist,
  ): Promise<BattleStatus> {
    const battle = await this.dataSource
      .getRepository(BattleEntity)
      .findOne({ where: { id: battleId } });
    if (!battle) throw new NotFoundException("Battle not found");
    const participation = await this.dataSource
      .getRepository(BattleParticipantEntity)
      .findOne({
        where: {
          battleId,
          userId: requester.id,
          status: BattleParticipantStatus.JOINED,
        },
      });
    if (!participation && battle.status !== BattleStatus.COMPLETED) {
      throw new ForbiddenException(
        "Only battle participants can view judging status before results are ready",
      );
    }
    return battle.status;
  }

  async getParticipantArtworkUrl(
    battleId: string,
    artistId: string,
    requester: AuthenticatedArtist,
  ) {
    const competition = await this.liveSessions.getCompetitionState(battleId);
    const requesterParticipation = await this.dataSource
      .getRepository(BattleParticipantEntity)
      .findOne({
        where: {
          battleId,
          userId: requester.id,
          status: BattleParticipantStatus.JOINED,
        },
      });
    if (
      competition.status !== BattleStatus.READY_FOR_JUDGING &&
      competition.status !== BattleStatus.AUDIENCE_VOTING &&
      competition.status !== BattleStatus.COMPLETED
    ) {
      throw new ConflictException(
        "Artwork is available to battle participants after judging is ready",
      );
    }

    if (
      !requesterParticipation &&
      competition.status !== BattleStatus.COMPLETED
    ) {
      const canView = await this.audienceVoting.assertCanViewSubmittedArtwork(
        battleId,
        requester,
      );
      if (
        competition.status !== BattleStatus.AUDIENCE_VOTING ||
        !canView
      ) {
        throw new ForbiddenException(
          "Only joined artists and active spectators can access submitted artwork",
        );
      }
    }
    await this.assertJoinedArtist(battleId, artistId);
    const submissions = await this.dataSource
      .getRepository(ArtworkSubmissionEntity)
      .find({ where: { battleId } });
    if (submissions.length !== 2) {
      throw new ConflictException(
        "Both artists must submit final artwork before it can be viewed",
      );
    }
    const submission = submissions.find((item) => item.artistId === artistId);
    if (!submission) {
      throw new NotFoundException("Artwork submission not found");
    }

    return {
      battleId,
      artistId,
      url: await this.createSignedUrl(
        submission.permanentStoragePath ?? submission.storagePath,
      ),
      expiresInSeconds: SIGNED_URL_TTL_SECONDS,
    };
  }

  async getJudgeSubmissions(battleId: string) {
    const competition = await this.liveSessions.getCompetitionState(battleId);
    if (
      competition.status !== BattleStatus.READY_FOR_JUDGING &&
      competition.status !== BattleStatus.AUDIENCE_VOTING
    ) {
      throw new ConflictException(
        "The battle is not ready for AI judging",
      );
    }
    const submissions = await this.dataSource
      .getRepository(ArtworkSubmissionEntity)
      .find({ where: { battleId } });
    if (submissions.length !== 2) {
      throw new ConflictException(
        "Both artists must submit final artwork before AI judging",
      );
    }

    return {
      battleId,
      submissions: await Promise.all(
        submissions.map(async (submission) => ({
          artistId: submission.artistId,
          submittedAt: submission.submittedAt.toISOString(),
          contentType: "image/png",
          url: await this.createSignedUrl(submission.storagePath),
          expiresInSeconds: SIGNED_URL_TTL_SECONDS,
        })),
      ),
    };
  }

  async archiveSuccessfulSubmissions(battleId: string): Promise<void> {
    const result = await this.dataSource
      .getRepository(AiJudgingResultEntity)
      .findOne({ where: { battleId } });
    if (
      !result ||
      result.status !== AiJudgingStatus.SUCCEEDED ||
      !result.evaluationResult
    ) {
      throw new ConflictException(
        "Permanent artwork storage requires a successful AI evaluation",
      );
    }

    const artists = result.evaluationResult.artists;
    if (!Array.isArray(artists) || artists.length !== 2) {
      throw new ConflictException(
        "The successful AI evaluation does not identify both artists",
      );
    }
    const artistIds: string[] = [];
    for (const artist of artists) {
      if (!isRecord(artist) || typeof artist.artist_id !== "string") {
        throw new ConflictException(
          "The successful AI evaluation does not identify both artists",
        );
      }
      artistIds.push(artist.artist_id);
    }
    if (new Set(artistIds).size !== 2) {
      throw new ConflictException(
        "The successful AI evaluation contains duplicate artists",
      );
    }

    const submissions = await this.dataSource
      .getRepository(ArtworkSubmissionEntity)
      .find({ where: { battleId } });
    if (
      submissions.length !== 2 ||
      !artistIds.every((artistId) =>
        submissions.some((submission) => submission.artistId === artistId),
      )
    ) {
      throw new ConflictException(
        "Both evaluated artists must have an artwork submission",
      );
    }

    await this.ensurePrivateBucket();
    const uploadedPaths = new Map<string, string>();
    try {
      for (const artistId of artistIds) {
        const submission = submissions.find(
          (item) => item.artistId === artistId,
        )!;
        if (submission.permanentStoragePath) {
          continue;
        }
        if (submission.temporaryDeletedAt) {
          throw new ConflictException(
            "The temporary artwork was deleted before permanent storage completed",
          );
        }

        const original = await this.downloadTemporaryPng(
          submission.storagePath,
        );
        const webp = await this.convertToPermanentWebp(original);
        const webpPath = `${battleId}/${artistId}/${randomUUID()}.webp`;
        await this.uploadObject(webpPath, webp, "image/webp");
        uploadedPaths.set(artistId, webpPath);
      }
    } catch (error) {
      await this.discardUncommittedObjects([...uploadedPaths.values()]);
      throw error;
    }

    let persistedPaths: Map<string, string>;
    try {
      persistedPaths = await this.dataSource.transaction(async (manager) => {
        const resultRepository = manager.getRepository(AiJudgingResultEntity);
        const submissionRepository =
          manager.getRepository(ArtworkSubmissionEntity);
        const currentResult = await resultRepository.findOne({
          where: { battleId },
          lock: { mode: "pessimistic_write" },
        });
        if (
          !currentResult ||
          currentResult.status !== AiJudgingStatus.SUCCEEDED ||
          !currentResult.evaluationResult
        ) {
          throw new ConflictException(
            "The successful AI result is no longer available",
          );
        }

        const currentSubmissions = await submissionRepository.find({
          where: { battleId },
          lock: { mode: "pessimistic_write" },
        });
        const paths = new Map<string, string>();
        for (const artistId of artistIds) {
          const submission = currentSubmissions.find(
            (item) => item.artistId === artistId,
          );
          const path =
            submission?.permanentStoragePath ?? uploadedPaths.get(artistId);
          if (!submission || !path) {
            throw new ConflictException(
              "Could not associate permanent artwork with both artists",
            );
          }
          submission.permanentStoragePath = path;
          paths.set(artistId, path);
        }
        await submissionRepository.save(currentSubmissions);
        currentResult.evaluationResult = {
          ...currentResult.evaluationResult,
          artwork_storage: {
            status: "CLEANUP_PENDING",
            paths: artistIds.map((artistId) => ({
              artist_id: artistId,
              storage_path: paths.get(artistId),
            })),
          },
        };
        await resultRepository.save(currentResult);
        return paths;
      });
    } catch (error) {
      await this.discardUncommittedObjects([...uploadedPaths.values()]);
      throw error;
    }

    await this.discardUncommittedObjects(
      [...uploadedPaths.entries()]
        .filter(([artistId, path]) => persistedPaths.get(artistId) !== path)
        .map(([, path]) => path),
    );
    await this.cleanupTemporarySubmissions(battleId);
  }

  private async downloadTemporaryPng(storagePath: string): Promise<Buffer> {
    const signedUrl = await this.createSignedUrl(storagePath);
    let response: Response;
    try {
      const signed = new URL(signedUrl);
      const project = new URL(this.storageConfiguration().url);
      if (signed.origin !== project.origin) {
        throw new BadGatewayException(
          "Supabase returned an artwork URL for an unexpected host",
        );
      }
      response = await fetch(signed, {
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      if (error instanceof BadGatewayException) {
        throw error;
      }
      throw new BadGatewayException(
        "Could not retrieve temporary artwork for conversion",
      );
    }
    if (!response.ok) {
      throw new BadGatewayException(
        `Could not retrieve temporary artwork (storage returned ${response.status})`,
      );
    }

    let bytes: ArrayBuffer;
    try {
      bytes = await response.arrayBuffer();
    } catch {
      throw new BadGatewayException(
        "Could not read temporary artwork for conversion",
      );
    }
    if (bytes.byteLength > MAX_ARTWORK_FILE_BYTES) {
      throw new BadGatewayException(
        "Temporary artwork exceeds the configured image size limit",
      );
    }
    return Buffer.from(bytes);
  }

  private async convertToPermanentWebp(contents: Buffer): Promise<Buffer> {
    const source = sharp(contents, { failOn: "error", limitInputPixels: 100_000_000 });
    let lastOutput: Buffer | null = null;
    for (const quality of [90, 85, 80, 75]) {
      const output = await source
        .clone()
        .webp({ quality, effort: 6, smartSubsample: true })
        .toBuffer();
      if (output.byteLength <= MAX_PERMANENT_ARTWORK_BYTES) {
        return output;
      }
      lastOutput = output;
    }
    if (!lastOutput) {
      throw new BadGatewayException("Could not convert artwork to WebP");
    }
    return lastOutput;
  }

  private async cleanupTemporarySubmissions(battleId: string): Promise<void> {
    const submissionsRepository =
      this.dataSource.getRepository(ArtworkSubmissionEntity);
    const submissions = await submissionsRepository.find({
      where: { battleId },
    });
    for (const submission of submissions) {
      if (submission.temporaryDeletedAt) {
        continue;
      }
      try {
        await this.deleteStorageObject(submission.storagePath);
        submission.temporaryDeletedAt = new Date();
        await submissionsRepository.save(submission);
      } catch {
        this.logger.error(
          `Could not clean temporary artwork for battle ${battleId} artist ${submission.artistId}; permanent artwork and judging result are retained`,
        );
      }
    }

    const currentSubmissions = await submissionsRepository.find({
      where: { battleId },
    });
    const ready =
      currentSubmissions.length === 2 &&
      currentSubmissions.every(
        (submission) =>
          submission.permanentStoragePath && submission.temporaryDeletedAt,
      );
    await this.dataSource.transaction(async (manager) => {
      const results = manager.getRepository(AiJudgingResultEntity);
      const result = await results.findOne({
        where: { battleId },
        lock: { mode: "pessimistic_write" },
      });
      if (
        !result ||
        result.status !== AiJudgingStatus.SUCCEEDED ||
        !result.evaluationResult
      ) {
        return;
      }
      const storage =
        isRecord(result.evaluationResult.artwork_storage)
          ? result.evaluationResult.artwork_storage
          : {};
      result.evaluationResult = {
        ...result.evaluationResult,
        artwork_storage: {
          ...storage,
          status: ready ? "READY" : "CLEANUP_PENDING",
        },
      };
      await results.save(result);
    });
  }

  private async discardUncommittedObjects(paths: string[]): Promise<void> {
    for (const path of paths) {
      try {
        await this.deleteStorageObject(path);
      } catch {
        this.logger.error(
          "Could not remove an uncommitted permanent artwork object",
        );
      }
    }
  }

  private validatePng(file: Express.Multer.File): void {
    if (
      file.size > MAX_ARTWORK_FILE_BYTES ||
      file.buffer.byteLength > MAX_ARTWORK_FILE_BYTES
    ) {
      throw new BadRequestException("Artwork must be 10 MB or smaller");
    }
    if (file.size !== file.buffer.byteLength) {
      throw new BadRequestException("Uploaded artwork size is invalid");
    }
    if (
      file.size < pngSignature.length ||
      file.mimetype !== "image/png" ||
      !file.originalname.toLowerCase().endsWith(".png") ||
      !file.buffer.subarray(0, pngSignature.length).equals(pngSignature)
    ) {
      throw new BadRequestException("Artwork must be a valid PNG file");
    }
  }

  private async assertJoinedArtist(
    battleId: string,
    artistId: string,
  ): Promise<BattleParticipantEntity> {
    const battle = await this.dataSource
      .getRepository(BattleEntity)
      .findOne({ where: { id: battleId } });
    if (!battle) {
      throw new NotFoundException("Battle not found");
    }
    const participation = await this.dataSource
      .getRepository(BattleParticipantEntity)
      .findOne({
        where: {
          battleId,
          userId: artistId,
          status: BattleParticipantStatus.JOINED,
        },
      });
    if (!participation) {
      throw new ForbiddenException(
        "Only the two joined battle artists can access artwork submissions",
      );
    }
    if (
      (participation.role === "CREATOR" &&
        participation.userId !== battle.creatorUserId) ||
      (participation.role === "OPPONENT" &&
        participation.userId === battle.creatorUserId)
    ) {
      throw new ForbiddenException(
        "Only the creator and accepted opponent can access artwork submissions",
      );
    }
    return participation;
  }

  private async assertSubmissionWindowOpen(battleId: string): Promise<void> {
    const competition = await this.liveSessions.getCompetitionState(battleId);
    if (competition.status !== BattleStatus.SUBMISSION) {
      throw new ConflictException(
        "Final artwork can only be submitted during the submission phase",
      );
    }
    if (
      !competition.submissionDeadlineAt ||
      Date.parse(competition.submissionDeadlineAt) <= Date.now()
    ) {
      throw new ConflictException("The submission deadline has passed");
    }
  }

  private async saveSubmission(
    battleId: string,
    artistId: string,
    storagePath: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const battles = manager.getRepository(BattleEntity);
      const participants = manager.getRepository(BattleParticipantEntity);
      const sessions = manager.getRepository(LiveSessionEntity);
      const submissions = manager.getRepository(ArtworkSubmissionEntity);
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
          userId: artistId,
          status: BattleParticipantStatus.JOINED,
        },
      });
      if (!participation) {
        throw new ForbiddenException(
          "Only the two joined battle artists can submit artwork",
        );
      }

      const session = await sessions.findOne({
        where: { battleId, status: LiveSessionStatus.LIVE },
        order: { createdAt: "DESC" },
        lock: { mode: "pessimistic_write" },
      });
      if (!session) {
        throw new ConflictException("Live submission session not found");
      }
      if (battle.status !== BattleStatus.SUBMISSION) {
        throw new ConflictException(
          "Final artwork can only be submitted during the submission phase",
        );
      }
      if (!session.submissionDeadlineAt) {
        throw new ConflictException("The submission deadline is unavailable");
      }
      if (session.submissionDeadlineAt.getTime() <= Date.now()) {
        const previousStatus = battle.status;
        session.competitionPhase = CompetitionPhase.READY_FOR_JUDGING;
        battle.status = BattleStatus.READY_FOR_JUDGING;
        await sessions.save(session);
        await battles.save(battle);
        return {
          expired: true as const,
          battleId,
          sessionId: session.id,
          deadlineAt: session.submissionDeadlineAt.toISOString(),
          previousStatus,
        };
      }

      const existing = await submissions.findOne({
        where: { battleId, artistId },
      });
      if (existing) {
        throw new ConflictException(
          "You have already submitted final artwork for this battle",
        );
      }

      const submission = submissions.create({
        battleId,
        artistId,
        storagePath,
      });
      await submissions.save(submission);
      const submissionsCount = await submissions.count({ where: { battleId } });
      const readyForJudging = submissionsCount === 2;
      if (readyForJudging) {
        const savedSubmissions = await submissions.find({
          where: { battleId },
        });
        const joinedParticipants = await participants.find({
          where: {
            battleId,
            status: BattleParticipantStatus.JOINED,
          },
        });
        const artistA = joinedParticipants.find(
          (participant) => participant.userId === battle.creatorUserId,
        );
        const artistB = joinedParticipants.find(
          (participant) => participant.userId !== battle.creatorUserId,
        );
        const bothParticipantsSubmitted =
          joinedParticipants.length === 2 &&
          artistA !== undefined &&
          artistB !== undefined &&
          savedSubmissions.some((item) => item.artistId === artistA.userId) &&
          savedSubmissions.some((item) => item.artistId === artistB.userId);
        if (bothParticipantsSubmitted && artistA && artistB) {
          const votingSessions = manager.getRepository(
            AudienceVotingSessionEntity,
          );
          const existingVotingSession = await votingSessions.findOne({
            where: { battleId },
          });
          if (!existingVotingSession) {
            await votingSessions.save(
              votingSessions.create({
                battleId,
                artistAId: artistA.userId,
                artistBId: artistB.userId,
                status: AudienceVotingStatus.PENDING,
                connectedSpectatorsAtStart: 0,
                openedAt: null,
                deadlineAt: null,
                closedAt: null,
                artistAVotes: 0,
                artistBVotes: 0,
                artistAPercentage: 0,
                artistBPercentage: 0,
                totalValidVotes: 0,
                outcome: null,
              }),
            );
          }
        }
        session.competitionPhase = CompetitionPhase.READY_FOR_JUDGING;
        battle.status = BattleStatus.READY_FOR_JUDGING;
        await sessions.save(session);
        await battles.save(battle);
      }

      return {
        expired: false as const,
        role: participation.role,
        submittedAt: submission.submittedAt,
        submissionsCount,
        readyForJudging,
      };
    });
  }

  private emitDeadlineTransition(
    battleId: string,
    sessionId: string,
    deadlineAt: string,
  ): void {
    this.gateway.emit("submission.deadline.expired", {
      battleId,
      sessionId,
      deadlineAt,
    });
    this.gateway.emit("battle.phase.changed", {
      battleId,
      phase: CompetitionPhase.READY_FOR_JUDGING,
    });
    this.gateway.emit("battle.status.changed", {
      battleId,
      previousStatus: BattleStatus.SUBMISSION,
      status: BattleStatus.READY_FOR_JUDGING,
    });
  }

  private async ensurePrivateBucket(): Promise<void> {
    let response = await this.storageRequest(
      `/bucket/${ARTWORK_STORAGE_BUCKET}`,
      { method: "GET" },
    );
    if (await this.isMissingBucketResponse(response)) {
      const createResponse = await this.storageRequest("/bucket", {
        method: "POST",
        body: JSON.stringify({
          id: ARTWORK_STORAGE_BUCKET,
          name: ARTWORK_STORAGE_BUCKET,
          public: false,
          file_size_limit: MAX_ARTWORK_FILE_BYTES,
          allowed_mime_types: ["image/png", "image/webp"],
        }),
      });
      if (!createResponse.ok && createResponse.status !== 409) {
        throw new BadGatewayException(
          `Could not create the private artwork bucket (storage returned ${createResponse.status})`,
        );
      }
      response = await this.storageRequest(
        `/bucket/${ARTWORK_STORAGE_BUCKET}`,
        { method: "GET" },
      );
    }
    if (!response.ok) {
      throw new BadGatewayException(
        `Could not ensure the private artwork bucket (storage returned ${response.status})`,
      );
    }

    let bucket: unknown;
    try {
      bucket = await response.json();
    } catch {
      throw new BadGatewayException(
        "Supabase Storage returned an invalid bucket response",
      );
    }
    if (!isRecord(bucket) || typeof bucket.public !== "boolean") {
      throw new BadGatewayException(
        "Supabase Storage did not confirm the artwork bucket privacy setting",
      );
    }
    const bucketSettings: Record<string, unknown> = {};
    if (bucket.public === true) {
      bucketSettings.public = false;
    }
    const allowedMimeTypes = getAllowedMimeTypes(bucket);
    if (
      allowedMimeTypes &&
      ["image/png", "image/webp"].some(
        (type) => !allowedMimeTypes.includes(type),
      )
    ) {
      bucketSettings.allowed_mime_types = [
        ...new Set([...allowedMimeTypes, "image/png", "image/webp"]),
      ];
    }
    if (Object.keys(bucketSettings).length > 0) {
      const privacyResponse = await this.storageRequest(
        `/bucket/${ARTWORK_STORAGE_BUCKET}`,
        {
          method: "PUT",
          body: JSON.stringify(bucketSettings),
        },
      );
      if (!privacyResponse.ok) {
        throw new BadGatewayException(
          "Could not make the artwork bucket private",
        );
      }
      response = await this.storageRequest(
        `/bucket/${ARTWORK_STORAGE_BUCKET}`,
        { method: "GET" },
      );
      if (!response.ok) {
        throw new BadGatewayException(
          "Could not verify the artwork bucket privacy setting",
        );
      }
      try {
        bucket = await response.json();
      } catch {
        throw new BadGatewayException(
          "Supabase Storage returned an invalid bucket response",
        );
      }
    }
    const finalAllowedMimeTypes = getAllowedMimeTypes(bucket);
    if (
      !isRecord(bucket) ||
      bucket.public !== false ||
      (finalAllowedMimeTypes &&
        ["image/png", "image/webp"].some(
          (type) => !finalAllowedMimeTypes.includes(type),
        ))
    ) {
      throw new BadGatewayException(
        "Supabase Storage did not confirm private PNG and WebP artwork storage",
      );
    }
  }

  private async isMissingBucketResponse(response: Response): Promise<boolean> {
    if (response.status === 404) {
      return true;
    }
    if (response.status !== 400) {
      return false;
    }

    let errorBody: unknown;
    try {
      errorBody = await response.clone().json();
    } catch {
      return false;
    }
    return (
      typeof errorBody === "object" &&
      errorBody !== null &&
      "code" in errorBody &&
      errorBody.code === "NoSuchBucket"
    );
  }

  private async uploadObject(
    storagePath: string,
    contents: Buffer,
    contentType = "image/png",
  ): Promise<void> {
    const body = new ArrayBuffer(contents.byteLength);
    new Uint8Array(body).set(contents);
    const response = await this.storageRequest(
      `/object/${ARTWORK_STORAGE_BUCKET}/${this.encodeStoragePath(storagePath)}`,
      {
        method: "POST",
        headers: { "Content-Type": contentType, "x-upsert": "false" },
        body,
      },
    );
    if (!response.ok) {
      throw new BadGatewayException(
        `Supabase Storage rejected the artwork upload (storage returned ${response.status})`,
      );
    }
  }

  private async deleteStorageObject(storagePath: string): Promise<void> {
    const response = await this.storageRequest(
      `/object/${ARTWORK_STORAGE_BUCKET}`,
      {
        method: "DELETE",
        body: JSON.stringify({
          prefixes: [storagePath],
        }),
      },
    );
    if (!response.ok && response.status !== 404) {
      throw new BadGatewayException(
        `Could not delete temporary artwork (storage returned ${response.status})`,
      );
    }
  }

  private async createSignedUrl(storagePath: string): Promise<string> {
    await this.ensurePrivateBucket();
    const response = await this.storageRequest(
      `/object/sign/${ARTWORK_STORAGE_BUCKET}/${this.encodeStoragePath(storagePath)}`,
      {
        method: "POST",
        body: JSON.stringify({ expiresIn: SIGNED_URL_TTL_SECONDS }),
      },
    );
    if (!response.ok) {
      throw new BadGatewayException(
        `Could not create temporary artwork access (storage returned ${response.status})`,
      );
    }
    let result: unknown;
    try {
      result = await response.json();
    } catch {
      throw new BadGatewayException(
        "Supabase Storage returned an invalid signed URL response",
      );
    }
    const signedUrl =
      typeof result === "object" && result !== null && "signedURL" in result
        ? result.signedURL
        : null;
    if (typeof signedUrl !== "string" || !signedUrl) {
      throw new BadGatewayException(
        "Supabase Storage did not return a signed artwork URL",
      );
    }
    if (/^https?:\/\//i.test(signedUrl)) {
      return signedUrl;
    }
    const { url } = this.storageConfiguration();
    return `${url}/storage/v1${signedUrl.startsWith("/") ? signedUrl : `/${signedUrl}`}`;
  }

  private async removeUncommittedObject(
    storagePath: string,
    originalError: unknown,
  ): Promise<void> {
    try {
      const response = await this.storageRequest("/object/" + ARTWORK_STORAGE_BUCKET, {
        method: "DELETE",
        body: JSON.stringify({ prefixes: [storagePath] }),
      });
      if (!response.ok) {
        throw new Error(`Storage returned ${response.status}`);
      }
    } catch (cleanupError) {
      this.logger.error(
        `Could not remove uncommitted artwork object ${storagePath}; original error: ${
          originalError instanceof Error ? originalError.message : "unknown"
        }`,
        cleanupError instanceof Error ? cleanupError.stack : undefined,
      );
    }
  }

  private async storageRequest(
    path: string,
    options: RequestInit,
  ): Promise<Response> {
    const { url, apiKey } = this.storageConfiguration();
    const headers = new Headers(options.headers);
    headers.set("apikey", apiKey);
    if (apiKey.startsWith("sb_secret_")) {
      headers.delete("Authorization");
    } else {
      headers.set("Authorization", `Bearer ${apiKey}`);
    }
    if (options.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    try {
      return await fetch(`${url}/storage/v1${path}`, {
        ...options,
        headers,
      });
    } catch {
      throw new BadGatewayException("Could not reach Supabase Storage");
    }
  }

  private storageConfiguration(): { url: string; apiKey: string } {
    const url = this.config.get<string>("SUPABASE_URL")?.replace(/\/+$/, "");
    const apiKey =
      this.config.get<string>("SUPABASE_SECRET_KEY") ||
      this.config.get<string>("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !apiKey) {
      throw new InternalServerErrorException(
        "Artwork storage is not configured; set SUPABASE_URL and SUPABASE_SECRET_KEY",
      );
    }
    return { url, apiKey };
  }

  private encodeStoragePath(path: string): string {
    return path.split("/").map(encodeURIComponent).join("/");
  }
}
