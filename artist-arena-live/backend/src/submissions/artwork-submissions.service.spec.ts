import { ConflictException, ForbiddenException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DataSource, EntityManager } from "typeorm";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { BattleEntity } from "../battles/entities/battle.entity";
import {
  BattleParticipantRole,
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
import {
  AiJudgingResultEntity,
  AiJudgingStatus,
} from "./entities/ai-judging-result.entity";
import { ArtworkSubmissionEntity } from "./entities/artwork-submission.entity";
import { AudienceVotingSessionEntity } from "../voting/entities/audience-voting-session.entity";
import { AudienceVotingStatus } from "../voting/audience-voting.enums";
import { ArtworkSubmissionsService } from "./artwork-submissions.service";

const sharp: typeof import("sharp").default = require("sharp");

const battleId = "86a59fc7-3df0-44d0-bf6d-02f479bcfa00";
const creatorId = "7e8f6101-a998-4b54-a162-f0dca62403e0";
const opponentId = "96418ee2-180a-4a56-9cf9-27c32b9dc508";
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);

function createHarness(
  storageKey = "service-role-secret",
  storageKeyName: "SUPABASE_SECRET_KEY" | "SUPABASE_SERVICE_ROLE_KEY" =
    "SUPABASE_SECRET_KEY",
) {
  const battle = Object.assign(new BattleEntity(), {
    id: battleId,
    creatorUserId: creatorId,
    status: BattleStatus.SUBMISSION,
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
  const session = Object.assign(new LiveSessionEntity(), {
    id: "c04f0390-0ca5-4db4-b11e-dd2cbf3433da",
    battleId,
    status: LiveSessionStatus.LIVE,
    competitionPhase: CompetitionPhase.SUBMISSION,
    submissionDeadlineAt: new Date(Date.now() + 60_000),
  });
  const rows: ArtworkSubmissionEntity[] = [];

  const battlesRepository = {
    findOne: jest.fn(async () => battle),
    save: jest.fn(async (value: BattleEntity) => value),
  };
  const participantsRepository = {
    findOne: jest.fn(async (options: { where: Record<string, unknown> }) =>
      participants.find(
        (participant) =>
          participant.battleId === options.where.battleId &&
          participant.userId === options.where.userId &&
          participant.status === options.where.status,
      ) ?? null,
    ),
    find: jest.fn(async () => participants),
  };
  const sessionsRepository = {
    findOne: jest.fn(async () => session),
    save: jest.fn(async (value: LiveSessionEntity) => value),
  };
  const submissionsRepository = {
    create: jest.fn((values: Partial<ArtworkSubmissionEntity>) =>
      Object.assign(new ArtworkSubmissionEntity(), values, {
        submittedAt: new Date(),
      }),
    ),
    findOne: jest.fn(async (options: { where: Record<string, unknown> }) =>
      rows.find(
        (row) =>
          row.battleId === options.where.battleId &&
          row.artistId === options.where.artistId,
      ) ?? null,
    ),
    find: jest.fn(async () => rows),
    save: jest.fn(
      async (
        values: ArtworkSubmissionEntity | ArtworkSubmissionEntity[],
      ) => {
        const items = Array.isArray(values) ? values : [values];
        for (const value of items) {
          const index = rows.findIndex(
            (row) =>
              row.battleId === value.battleId &&
              row.artistId === value.artistId,
          );
          if (index < 0) rows.push(value);
          else rows[index] = value;
        }
        return values;
      },
    ),
    count: jest.fn(async () => rows.length),
  };
  const aiResult = Object.assign(new AiJudgingResultEntity(), {
    id: "c04f0390-0ca5-4db4-b11e-dd2cbf3433da",
    battleId,
    status: AiJudgingStatus.SUCCEEDED,
    attemptCount: 1,
    attemptStartedAt: new Date(),
    failureReason: null,
    evaluationResult: {
      battle_id: battleId,
      topic: "Draw a city after rain",
      status: "SUCCEEDED",
      artists: [creatorId, opponentId].map((artist_id) => ({ artist_id })),
      weights: { aesthetic: 0.6, topic_relevance: 0.4 },
      models: {},
      evaluated_at: new Date().toISOString(),
    },
    evaluatedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const aiResultsRepository = {
    findOne: jest.fn(async () => aiResult),
    save: jest.fn(async (value: AiJudgingResultEntity) => {
      Object.assign(aiResult, value);
      return aiResult;
    }),
  };
  const audienceVotingSessions: AudienceVotingSessionEntity[] = [];
  const audienceVotingRepository = {
    create: jest.fn((values: Partial<AudienceVotingSessionEntity>) =>
      Object.assign(new AudienceVotingSessionEntity(), values),
    ),
    findOne: jest.fn(async () => audienceVotingSessions[0] ?? null),
    save: jest.fn(async (value: AudienceVotingSessionEntity) => {
      audienceVotingSessions.push(value);
      return value;
    }),
  };
  const getRepository = jest.fn((entity: unknown) => {
    if (entity === BattleEntity) return battlesRepository;
    if (entity === BattleParticipantEntity) return participantsRepository;
    if (entity === LiveSessionEntity) return sessionsRepository;
    if (entity === AiJudgingResultEntity) return aiResultsRepository;
    if (entity === AudienceVotingSessionEntity) return audienceVotingRepository;
    return submissionsRepository;
  });
  const manager = { getRepository };
  const dataSource = {
    getRepository,
    transaction: jest.fn(
      <T>(work: (transactionManager: EntityManager) => Promise<T>) =>
        work(manager as unknown as EntityManager),
    ),
  };
  const competitionState = {
    battleId,
    status: BattleStatus.SUBMISSION,
    phase: CompetitionPhase.SUBMISSION,
    submissionDeadlineAt: session.submissionDeadlineAt.toISOString(),
    submissionRemainingSeconds: 60,
    serverTime: new Date().toISOString(),
  };
  const liveSessions = {
    getCompetitionState: jest.fn().mockResolvedValue(competitionState),
  };
  const gateway = { emit: jest.fn() };
  const config = {
    get: jest.fn((key: string) =>
      key === "SUPABASE_URL"
        ? "https://supabase.example.test"
        : key === storageKeyName
          ? storageKey
          : undefined,
    ),
  };
  const service = new ArtworkSubmissionsService(
    dataSource as unknown as DataSource,
    config as unknown as ConfigService,
    liveSessions as unknown as LiveSessionsService,
    gateway as unknown as LiveArenaGateway,
    {
      assertCanViewSubmittedArtwork: jest.fn().mockResolvedValue(true),
    } as never,
  );

  return {
    service,
    battle,
    session,
    rows,
    participantsRepository,
    submissionsRepository,
    aiResult,
    aiResultsRepository,
    audienceVotingRepository,
    audienceVotingSessions,
    liveSessions,
    gateway,
  };
}

function makeFile(
  overrides: Partial<Express.Multer.File> = {},
): Express.Multer.File {
  return {
    fieldname: "artwork",
    originalname: "final.png",
    encoding: "7bit",
    mimetype: "image/png",
    size: png.length,
    destination: "",
    filename: "",
    path: "",
    buffer: png,
    stream: undefined as never,
    ...overrides,
  };
}

function mockStorageFetch(): jest.SpyInstance {
  return jest.spyOn(globalThis, "fetch").mockImplementation(
    async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return new Response("{}", { status: 200 });
      }
      if (String(_input).includes("/bucket/")) {
        return new Response(
          JSON.stringify({
            id: "live-arena-submissions",
            public: false,
            allowed_mime_types: ["image/png", "image/webp"],
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    },
  );
}

async function makeValidPng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 16,
      height: 16,
      channels: 4,
      background: { r: 35, g: 120, b: 210, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("ArtworkSubmissionsService", () => {
  let fetchSpy: jest.SpyInstance | undefined;

  afterEach(() => {
    fetchSpy?.mockRestore();
    fetchSpy = undefined;
  });

  it("accepts a valid PNG from a joined artist and stores only its path in the submission record", async () => {
    fetchSpy = mockStorageFetch();
    const { service, rows, battle, gateway } = createHarness();

    const result = await service.submit(battleId, { id: creatorId }, makeFile());

    expect(result).toMatchObject({
      battleId,
      artistId: creatorId,
      submissionsCount: 1,
      readyForJudging: false,
      status: BattleStatus.SUBMISSION,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].storagePath).toMatch(
      new RegExp(`^${battleId}/${creatorId}/.+\\.png$`),
    );
    expect("buffer" in rows[0]).toBe(false);
    expect(battle.status).toBe(BattleStatus.SUBMISSION);
    expect(gateway.emit).toHaveBeenCalledWith(
      "submission.received",
      expect.objectContaining({ battleId, artistId: creatorId }),
    );
  });

  it("uses a Supabase secret API key without an Authorization bearer token", async () => {
    fetchSpy = mockStorageFetch();
    const secretKey = "sb_secret_test";
    const { service } = createHarness(secretKey);

    await service.submit(battleId, { id: creatorId }, makeFile());

    expect(fetchSpy).toHaveBeenCalled();
    for (const [, init] of fetchSpy.mock.calls) {
      const headers = new Headers(init?.headers);
      expect(headers.get("apikey")).toBe(secretKey);
      expect(headers.get("Authorization")).toBeNull();
    }
  });

  it("creates the bucket when Supabase reports HTTP 400 with NoSuchBucket", async () => {
    let bucketChecks = 0;
    fetchSpy = jest.spyOn(globalThis, "fetch").mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (
          url.endsWith("/bucket/live-arena-submissions") &&
          (!init?.method || init.method === "GET")
        ) {
          bucketChecks += 1;
          if (bucketChecks === 1) {
            return new Response(
              JSON.stringify({
                statusCode: "404",
                error: "Bucket not found",
                message: "Bucket not found",
                code: "NoSuchBucket",
              }),
              { status: 400 },
            );
          }
          return new Response(
            JSON.stringify({ id: "live-arena-submissions", public: false }),
            { status: 200 },
          );
        }
        if (url.endsWith("/storage/v1/bucket") && init?.method === "POST") {
          expect(JSON.parse(String(init.body))).toMatchObject({
            id: "live-arena-submissions",
            name: "live-arena-submissions",
            public: false,
          });
          return new Response("{}", { status: 200 });
        }
        return new Response("{}", { status: 200 });
      },
    );
    const { service, rows } = createHarness();

    const result = await service.submit(
      battleId,
      { id: creatorId },
      makeFile(),
    );

    expect(result.submissionsCount).toBe(1);
    expect(rows).toHaveLength(1);
    expect(bucketChecks).toBe(2);
    expect(
      fetchSpy.mock.calls.filter(
        ([input, init]) =>
          String(input).endsWith("/storage/v1/bucket") &&
          init?.method === "POST",
      ),
    ).toHaveLength(1);
  });

  it("does not create the bucket for unrelated HTTP 400 responses", async () => {
    fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ statusCode: "400", message: "Invalid API key" }),
        { status: 400 },
      ),
    );
    const { service } = createHarness();

    await expect(
      service.submit(battleId, { id: creatorId }, makeFile()),
    ).rejects.toThrow("storage returned 400");
    expect(
      fetchSpy.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/storage/v1/bucket") &&
          init?.method === "POST",
      ),
    ).toBe(false);
  });

  it("keeps bearer authorization for the legacy service-role key", async () => {
    fetchSpy = mockStorageFetch();
    const legacyKey = "eyJlegacy-service-role";
    const { service } = createHarness(
      legacyKey,
      "SUPABASE_SERVICE_ROLE_KEY",
    );

    await service.submit(battleId, { id: creatorId }, makeFile());

    expect(fetchSpy).toHaveBeenCalled();
    for (const [, init] of fetchSpy.mock.calls) {
      const headers = new Headers(init?.headers);
      expect(headers.get("apikey")).toBe(legacyKey);
      expect(headers.get("Authorization")).toBe(`Bearer ${legacyKey}`);
    }
  });

  it("moves directly to READY_FOR_JUDGING when the second artist submits", async () => {
    fetchSpy = mockStorageFetch();
    const {
      service,
      rows,
      battle,
      session,
      gateway,
      audienceVotingSessions,
    } = createHarness();
    rows.push(
      Object.assign(new ArtworkSubmissionEntity(), {
        battleId,
        artistId: opponentId,
        storagePath: `${battleId}/${opponentId}/previous.png`,
        submittedAt: new Date(),
      }),
    );

    const result = await service.submit(
      battleId,
      { id: creatorId },
      makeFile(),
    );

    expect(result.readyForJudging).toBe(true);
    expect(result.status).toBe(BattleStatus.READY_FOR_JUDGING);
    expect(battle.status).toBe(BattleStatus.READY_FOR_JUDGING);
    expect(session.competitionPhase).toBe(CompetitionPhase.READY_FOR_JUDGING);
    expect(audienceVotingSessions).toHaveLength(1);
    expect(audienceVotingSessions[0]).toMatchObject({
      artistAId: creatorId,
      artistBId: opponentId,
      status: AudienceVotingStatus.PENDING,
    });
    expect(gateway.emit).toHaveBeenCalledWith(
      "battle.status.changed",
      expect.objectContaining({ status: BattleStatus.READY_FOR_JUDGING }),
    );
  });

  it("allows only one submission per artist and cleans up the uncommitted replacement upload", async () => {
    fetchSpy = mockStorageFetch();
    const { service, rows } = createHarness();
    rows.push(
      Object.assign(new ArtworkSubmissionEntity(), {
        battleId,
        artistId: creatorId,
        storagePath: `${battleId}/${creatorId}/already-submitted.png`,
        submittedAt: new Date(),
      }),
    );

    await expect(
      service.submit(battleId, { id: creatorId }, makeFile()),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(rows).toHaveLength(1);
    expect(
      fetchSpy.mock.calls.some(([, init]) => init?.method === "DELETE"),
    ).toBe(true);
  });

  it("rejects non-participants before accessing storage", async () => {
    fetchSpy = mockStorageFetch();
    const { service, participantsRepository } = createHarness();
    participantsRepository.findOne.mockResolvedValue(null);

    await expect(
      service.submit(
        battleId,
        { id: "82db4ec2-d87d-4c5a-9ab2-3df0ad1a580b" },
        makeFile(),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("serves permanent artwork to a participant through a short-lived signed URL after completion", async () => {
    const { service, rows, liveSessions } = createHarness();
    rows.push(
      ...[creatorId, opponentId].map((artistId) =>
        Object.assign(new ArtworkSubmissionEntity(), {
          battleId,
          artistId,
          storagePath: `${battleId}/${artistId}/submitted.png`,
          permanentStoragePath: `${battleId}/${artistId}/permanent.webp`,
          temporaryDeletedAt: new Date(),
          submittedAt: new Date(),
        }),
      ),
    );
    liveSessions.getCompetitionState.mockResolvedValue({
      battleId,
      status: BattleStatus.COMPLETED,
      phase: CompetitionPhase.READY_FOR_JUDGING,
      submissionDeadlineAt: null,
      submissionRemainingSeconds: null,
      serverTime: new Date().toISOString(),
    });
    fetchSpy = jest.spyOn(globalThis, "fetch").mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith("/bucket/live-arena-submissions")) {
          return new Response(
            JSON.stringify({
              id: "live-arena-submissions",
              public: false,
              allowed_mime_types: ["image/png", "image/webp"],
            }),
            { status: 200 },
          );
        }
        if (String(input).includes("/object/sign/")) {
          expect(JSON.parse(String(init?.body))).toEqual({ expiresIn: 300 });
          return new Response(
            JSON.stringify({
              signedURL:
                "/object/sign/live-arena-submissions/permanent.webp?token=short-lived",
            }),
            { status: 200 },
          );
        }
        return new Response("{}", { status: 200 });
      },
    );

    await expect(
      service.getParticipantArtworkUrl(battleId, creatorId, {
        id: opponentId,
      }),
    ).resolves.toMatchObject({
      battleId,
      artistId: creatorId,
      url: "https://supabase.example.test/storage/v1/object/sign/live-arena-submissions/permanent.webp?token=short-lived",
      expiresInSeconds: 300,
    });
  });

  it("rejects invalid PNG content and expired submission windows", async () => {
    fetchSpy = mockStorageFetch();
    const invalidFileHarness = createHarness();
    await expect(
      invalidFileHarness.service.submit(
        battleId,
        { id: creatorId },
        makeFile({
          buffer: Buffer.from("not png"),
          size: Buffer.from("not png").length,
        }),
      ),
    ).rejects.toThrow("valid PNG");
    expect(fetchSpy).not.toHaveBeenCalled();

    const expiredHarness = createHarness();
    expiredHarness.liveSessions.getCompetitionState.mockResolvedValue({
      battleId,
      status: BattleStatus.SUBMISSION,
      phase: CompetitionPhase.SUBMISSION,
      submissionDeadlineAt: new Date(Date.now() - 1000).toISOString(),
      submissionRemainingSeconds: 0,
      serverTime: new Date().toISOString(),
    });
    await expect(
      expiredHarness.service.submit(battleId, { id: creatorId }, makeFile()),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("archives WebP after judging, preserves scores on storage failure, and retries PNG cleanup separately", async () => {
    const sourcePng = await makeValidPng();
    const { service, rows, aiResult } = createHarness();
    rows.push(
      ...[creatorId, opponentId].map((artistId) =>
        Object.assign(new ArtworkSubmissionEntity(), {
          battleId,
          artistId,
          storagePath: `${battleId}/${artistId}/submitted.png`,
          permanentStoragePath: null,
          temporaryDeletedAt: null,
          submittedAt: new Date(),
        }),
      ),
    );
    let failWebpUpload = true;
    let failPngCleanup = false;
    let allowedMimeTypes = ["image/png"];
    const uploadedContentTypes: string[] = [];
    const uploadedWebpFiles: Buffer[] = [];
    const deletedPaths: string[] = [];
    fetchSpy = jest.spyOn(globalThis, "fetch").mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (
          url.endsWith("/bucket/live-arena-submissions") &&
          (!init?.method || init.method === "GET")
        ) {
          return new Response(
            JSON.stringify({
              id: "live-arena-submissions",
              public: false,
              allowed_mime_types: allowedMimeTypes,
            }),
            { status: 200 },
          );
        }
        if (
          url.endsWith("/bucket/live-arena-submissions") &&
          init?.method === "PUT"
        ) {
          const settings = JSON.parse(String(init.body)) as {
            allowed_mime_types: string[];
          };
          allowedMimeTypes = settings.allowed_mime_types;
          return new Response("{}", { status: 200 });
        }
        if (url.includes("/object/sign/") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              signedURL:
                "https://supabase.example.test/signed-original?token=test-only",
            }),
            { status: 200 },
          );
        }
        if (url.includes("/signed-original?") && !init?.method) {
          return new Response(new Uint8Array(sourcePng), {
            status: 200,
            headers: { "Content-Type": "image/png" },
          });
        }
        if (
          url.includes("/object/live-arena-submissions/") &&
          init?.method === "POST"
        ) {
          const contentType = new Headers(init.headers).get("Content-Type") ?? "";
          uploadedContentTypes.push(contentType);
          if (init.body instanceof ArrayBuffer) {
            uploadedWebpFiles.push(Buffer.from(init.body));
          }
          if (!allowedMimeTypes.includes(contentType)) {
            return new Response("disallowed type", { status: 415 });
          }
          if (failWebpUpload) {
            return new Response("upload failed", { status: 503 });
          }
          return new Response("{}", { status: 200 });
        }
        if (
          url.endsWith("/object/live-arena-submissions") &&
          init?.method === "DELETE"
        ) {
          const prefixes = (
            JSON.parse(String(init.body)) as { prefixes: string[] }
          ).prefixes;
          deletedPaths.push(...prefixes);
          if (failPngCleanup && prefixes.some((path) => path.endsWith(".png"))) {
            return new Response("cleanup failed", { status: 503 });
          }
          return new Response("{}", { status: 200 });
        }
        return new Response("{}", { status: 200 });
      },
    );

    await expect(
      service.archiveSuccessfulSubmissions(battleId),
    ).rejects.toThrow("storage returned 503");
    expect(rows.every((row) => row.permanentStoragePath == null)).toBe(true);
    expect(rows.every((row) => row.temporaryDeletedAt == null)).toBe(true);
    expect(aiResult.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(
      (aiResult.evaluationResult?.artists as { artist_id: string }[]).map(
        (artist) => artist.artist_id,
      ),
    ).toEqual([creatorId, opponentId]);
    expect(deletedPaths).toHaveLength(0);

    failWebpUpload = false;
    failPngCleanup = true;
    await service.archiveSuccessfulSubmissions(battleId);

    expect(rows.every((row) => row.permanentStoragePath?.endsWith(".webp"))).toBe(
      true,
    );
    for (const webpFile of uploadedWebpFiles) {
      expect((await sharp(webpFile).metadata()).format).toBe("webp");
      expect(webpFile.byteLength).toBeLessThanOrEqual(2 * 1024 * 1024);
    }
    expect(rows.every((row) => row.temporaryDeletedAt == null)).toBe(true);
    expect(aiResult.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(aiResult.evaluationResult?.artwork_storage).toMatchObject({
      status: "CLEANUP_PENDING",
      paths: expect.arrayContaining([
        expect.objectContaining({ artist_id: creatorId }),
        expect.objectContaining({ artist_id: opponentId }),
      ]),
    });

    failPngCleanup = false;
    const uploadCountBeforeCleanupRetry = uploadedContentTypes.length;
    await service.archiveSuccessfulSubmissions(battleId);

    expect(rows.every((row) => row.temporaryDeletedAt instanceof Date)).toBe(
      true,
    );
    expect(aiResult.evaluationResult?.artwork_storage).toMatchObject({
      status: "READY",
    });
    expect(uploadedContentTypes).toHaveLength(uploadCountBeforeCleanupRetry);
    expect(uploadedContentTypes).toEqual([
      "image/webp",
      "image/webp",
      "image/webp",
    ]);
  });
});
