import { ConfigService } from "@nestjs/config";
import { DataSource, EntityManager } from "typeorm";
import { BattleParticipantEntity } from "../battles/entities/battle-participant.entity";
import { BattleEntity } from "../battles/entities/battle.entity";
import {
  BattleParticipantRole,
  BattleParticipantStatus,
  BattleStatus,
} from "../battles/enums/battle.enums";
import { ArtworkSubmissionEntity } from "./entities/artwork-submission.entity";
import {
  AiJudgingResultEntity,
  AiJudgingStatus,
} from "./entities/ai-judging-result.entity";
import { AiJudgingService } from "./ai-judging.service";
import { ArtworkSubmissionsService } from "./artwork-submissions.service";

const battleId = "86a59fc7-3df0-44d0-bf6d-02f479bcfa00";
const creatorId = "7e8f6101-a998-4b54-a162-f0dca62403e0";
const opponentId = "96418ee2-180a-4a56-9cf9-27c32b9dc508";

function createHarness(
  initialResult?: Partial<AiJudgingResultEntity>,
  configOverrides: Record<string, string | undefined> = {},
) {
  const battle = Object.assign(new BattleEntity(), {
    id: battleId,
    description: "Draw a city after rain",
    status: BattleStatus.READY_FOR_JUDGING,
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
  const submissions = [
    Object.assign(new ArtworkSubmissionEntity(), {
      battleId,
      artistId: creatorId,
      storagePath: `${battleId}/${creatorId}/creator.png`,
    }),
    Object.assign(new ArtworkSubmissionEntity(), {
      battleId,
      artistId: opponentId,
      storagePath: `${battleId}/${opponentId}/opponent.png`,
    }),
  ];
  let savedResult: AiJudgingResultEntity | null = initialResult
    ? Object.assign(
        new AiJudgingResultEntity(),
        {
          id: "c04f0390-0ca5-4db4-b11e-dd2cbf3433da",
          battleId,
          status: AiJudgingStatus.FAILED,
          attemptCount: 1,
          attemptStartedAt: new Date(Date.now() - 10_000),
          failureReason: "AI Judge service returned HTTP 503",
          evaluationResult: null,
          evaluatedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        initialResult,
      )
    : null;

  const battleRepository = {
    findOne: jest.fn(async () => battle),
  };
  const participantRepository = {
    find: jest.fn(async () => participants),
  };
  const submissionRepository = {
    find: jest.fn(async () => submissions),
  };
  const resultRepository = {
    findOne: jest.fn(async () => savedResult),
    create: jest.fn((values: Partial<AiJudgingResultEntity>) =>
      Object.assign(new AiJudgingResultEntity(), values, {
        id: "c04f0390-0ca5-4db4-b11e-dd2cbf3433da",
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ),
    save: jest.fn(async (value: AiJudgingResultEntity) => {
      value.updatedAt = new Date();
      savedResult = value;
      return value;
    }),
  };
  const getRepository = jest.fn((entity: unknown) => {
    if (entity === BattleEntity) return battleRepository;
    if (entity === BattleParticipantEntity) return participantRepository;
    if (entity === ArtworkSubmissionEntity) return submissionRepository;
    return resultRepository;
  });
  const manager = { getRepository };
  const dataSource = {
    getRepository,
    transaction: jest.fn(
      <T>(work: (transactionManager: EntityManager) => Promise<T>) =>
        work(manager as unknown as EntityManager),
    ),
  };
  const signedSubmissions = {
    battleId,
    submissions: [
      {
        artistId: creatorId,
        url: `https://storage.example/storage/v1/object/sign/live-arena-submissions/${creatorId}.png?token=a`,
      },
      {
        artistId: opponentId,
        url: `https://storage.example/storage/v1/object/sign/live-arena-submissions/${opponentId}.png?token=b`,
      },
    ],
  };
  const artworkSubmissions = {
    getJudgeSubmissions: jest.fn().mockResolvedValue(signedSubmissions),
    archiveSuccessfulSubmissions: jest.fn().mockResolvedValue(undefined),
  };
  const configValues: Record<string, string | undefined> = {
    AI_JUDGE_URL: "http://localhost:8000",
    AI_JUDGE_API_KEY: "test-secret",
    SUPABASE_URL: "https://storage.example",
    ...configOverrides,
  };
  const config = {
    get: jest.fn((key: string) => configValues[key]),
  };
  const service = new AiJudgingService(
    dataSource as unknown as DataSource,
    config as unknown as ConfigService,
    artworkSubmissions as unknown as ArtworkSubmissionsService,
    { completeIfReady: jest.fn().mockResolvedValue(undefined) } as never,
  );
  return {
    service,
    resultRepository,
    get savedResult() {
      return savedResult;
    },
    artworkSubmissions,
    signedSubmissions,
  };
}

function makeEvaluationResponse() {
  return {
    battle_id: battleId,
    topic: "Draw a city after rain",
    status: "SUCCEEDED",
    artists: [creatorId, opponentId].map((artist_id) => ({
      artist_id,
      topic_relevance: { raw: 0.25, score_0_to_100: 62.5 },
      aesthetic: { raw: 5.5, score_0_to_100: 50 },
      combined_score_0_to_100: 56.25,
    })),
    weights: { topic_relevance: 0.5, aesthetic: 0.5 },
    normalization: { topic_relevance: "mapped", aesthetic: "mapped" },
    models: { clip: { name: "ViT-B-32" }, aesthetic: { name: "LAION" } },
    evaluated_at: new Date().toISOString(),
    inference_time_ms: 10,
  };
}

type GeminiRequestBody = {
  contents?: {
    role?: string;
    parts?: {
      text?: string;
      inline_data?: {
        mime_type?: string;
        data?: string;
      };
    }[];
  }[];
  generationConfig?: {
    responseMimeType?: string;
    responseSchema?: {
      type?: string;
      properties?: Record<
        string,
        { type?: string; minimum?: number; maximum?: number }
      >;
      required?: string[];
      propertyOrdering?: string[];
    };
  };
};

function mockHostedFetch(
  respond: (
    artwork: string,
    body: GeminiRequestBody,
  ) => Response | Promise<Response>,
): jest.SpyInstance {
  return jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.startsWith("https://storage.example/")) {
      const artwork = url.includes(creatorId)
        ? "creator-artwork"
        : "opponent-artwork";
      return new Response(
        Buffer.concat([
          PNG_SIGNATURE_FOR_TEST,
          Buffer.from(artwork),
        ]),
        { headers: { "content-type": "image/png" } },
      );
    }

    const body = JSON.parse(String(init?.body)) as GeminiRequestBody;
    const parts = body.contents?.[0]?.parts ?? [];
    const imagePart = parts.find((part) => part.inline_data);
    if (
      typeof parts.find((part) => part.text)?.text !== "string" ||
      typeof imagePart?.inline_data?.data !== "string" ||
      imagePart.inline_data.mime_type !== "image/png"
    ) {
      throw new Error("Gemini request did not include PNG bytes and a prompt");
    }
    const imageBytes = Buffer.from(imagePart.inline_data.data, "base64");
    if (!imageBytes.subarray(0, PNG_SIGNATURE_FOR_TEST.length).equals(PNG_SIGNATURE_FOR_TEST)) {
      throw new Error("Gemini inline image data is not the expected PNG");
    }
    const artwork = imageBytes.subarray(PNG_SIGNATURE_FOR_TEST.length).toString();
    return respond(artwork, body);
  });
}

const PNG_SIGNATURE_FOR_TEST = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function geminiResponse(scores: unknown): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(scores) }],
          },
          finishReason: "STOP",
        },
      ],
    }),
    { status: 200 },
  );
}

function hostedConfig(): Record<string, string | undefined> {
  return {
    AI_JUDGE_PROVIDER: "hosted",
    AI_JUDGE_URL: undefined,
    AI_JUDGE_API_KEY: undefined,
    GEMINI_MODEL: "gemini-test-vision",
    GEMINI_API_KEY: "test-gemini-key",
  };
}

describe("AiJudgingService", () => {
  let fetchSpy: jest.SpyInstance | undefined;

  afterEach(() => {
    fetchSpy?.mockRestore();
    fetchSpy = undefined;
  });

  it("persists the returned breakdown before marking the evaluation successful", async () => {
    const harness = createHarness();
    fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify(makeEvaluationResponse()), { status: 200 }),
      );

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(result.evaluationResult).toMatchObject({
      battle_id: battleId,
      judge: {
        provider: "local",
        scoring_method_version: "openclip-cosine-laion-linear-v1",
      },
      artists: expect.arrayContaining([
        expect.objectContaining({
          artist_id: creatorId,
          topic_relevance: { raw: 0.25, score_0_to_100: 62.5 },
          aesthetic: { raw: 5.5, score_0_to_100: 50 },
        }),
        expect.objectContaining({
          artist_id: opponentId,
          topic_relevance: { raw: 0.25, score_0_to_100: 62.5 },
          aesthetic: { raw: 5.5, score_0_to_100: 50 },
        }),
      ]),
      artwork_storage: { status: "PENDING" },
    });
    expect(harness.savedResult?.attemptCount).toBe(1);
    expect(harness.savedResult?.evaluatedAt).toBeInstanceOf(Date);
    expect(harness.resultRepository.save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        status: AiJudgingStatus.SUCCEEDED,
        evaluationResult: expect.any(Object),
      }),
    );
    const requestBody = JSON.parse(
      String(fetchSpy.mock.calls[0][1]?.body),
    ) as { topic: string; artists: { artist_id: string }[] };
    expect(requestBody.topic).toBe("Draw a city after rain");
    expect(requestBody.artists.map((artist) => artist.artist_id)).toEqual([
      creatorId,
      opponentId,
    ]);
    expect(String(fetchSpy.mock.calls[0][0])).toBe(
      "http://localhost:8000/evaluate",
    );
  });

  it("uses hosted scores in the existing result contract without local judge credentials", async () => {
    const harness = createHarness(undefined, {
      ...hostedConfig(),
      TOPIC_RELEVANCE_WEIGHT: "0.25",
      AESTHETIC_WEIGHT: "0.75",
    });
    fetchSpy = mockHostedFetch((artwork) => {
      const scores = artwork.startsWith("creator")
        ? { topic_relevance: 81.236, aesthetic: 40.239 }
        : { topic_relevance: 22.226, aesthetic: 92.226 };
      return geminiResponse(scores);
    });

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(result.evaluationResult).toMatchObject({
      battle_id: battleId,
      topic: "Draw a city after rain",
      status: "SUCCEEDED",
      judge: {
        provider: "hosted",
        model_identifier: "gemini-test-vision",
        scoring_method_version: "gemini-vision-rubric-v1",
        label: "Google Gemini · gemini-test-vision",
      },
      weights: { topic_relevance: 0.25, aesthetic: 0.75 },
      artists: [
        {
          artist_id: creatorId,
          topic_relevance: { raw: null, score_0_to_100: 81.24 },
          aesthetic: { raw: null, score_0_to_100: 40.24 },
          combined_score_0_to_100: 50.49,
        },
        {
          artist_id: opponentId,
          topic_relevance: { raw: null, score_0_to_100: 22.23 },
          aesthetic: { raw: null, score_0_to_100: 92.23 },
          combined_score_0_to_100: 74.73,
        },
      ],
      artwork_storage: { status: "PENDING" },
    });
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    const geminiCalls = fetchSpy.mock.calls.filter(([input]) =>
      String(input).includes("generativelanguage.googleapis.com"),
    );
    expect(geminiCalls).toHaveLength(2);
    expect(geminiCalls[0][1]?.headers).toMatchObject({
      "x-goog-api-key": "test-gemini-key",
    });
    expect(String(geminiCalls[0][0])).toContain(
      "/models/gemini-test-vision:generateContent",
    );
    const geminiBody = JSON.parse(
      String(geminiCalls[0][1]?.body),
    ) as GeminiRequestBody;
    const requestParts = geminiBody.contents?.[0]?.parts ?? [];
    const requestPrompt = requestParts.find((part) => part.text)?.text ?? "";
    expect(requestPrompt).toContain("Draw a city after rain");
    expect(requestPrompt).toContain(
      "Do not use a default or placeholder score.",
    );
    expect(requestPrompt).toContain(
      "50 means a partial or broadly recognizable match",
    );
    expect(requestPrompt).toContain(
      "Choose any numeric value from 0 to 100, including values between the anchors",
    );
    expect(requestPrompt).not.toContain('"topic_relevance": 0');
    expect(requestPrompt.endsWith(
      "Return only the JSON object containing your two scores. Use the rubric to select each score independently. Omit explanations, visible details, headings, Markdown, artist IDs, and the combined score.",
    )).toBe(true);
    const inlineImage = requestParts.find((part) => part.inline_data)?.inline_data;
    expect(inlineImage?.mime_type).toBe("image/png");
    expect(Buffer.from(inlineImage?.data ?? "", "base64").subarray(
      PNG_SIGNATURE_FOR_TEST.length,
    ).toString()).toBe("creator-artwork");
    expect(geminiBody.generationConfig).toMatchObject({
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        required: ["topic_relevance", "aesthetic"],
        propertyOrdering: ["topic_relevance", "aesthetic"],
      },
    });
    expect(
      Object.keys(geminiBody.generationConfig?.responseSchema?.properties ?? {})
        .sort(),
    ).toEqual(["aesthetic", "topic_relevance"]);
    expect(
      geminiBody.generationConfig?.responseSchema?.properties,
    ).toEqual({
      topic_relevance: { type: "NUMBER", minimum: 0, maximum: 100 },
      aesthetic: { type: "NUMBER", minimum: 0, maximum: 100 },
    });
  });

  it("uses equal hosted weights by default", async () => {
    const harness = createHarness(undefined, hostedConfig());
    fetchSpy = mockHostedFetch(() =>
      geminiResponse({ topic_relevance: 80, aesthetic: 60 }),
    );

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.evaluationResult).toMatchObject({
      weights: { topic_relevance: 0.5, aesthetic: 0.5 },
      artists: [
        { combined_score_0_to_100: 70 },
        { combined_score_0_to_100: 70 },
      ],
    });
  });

  it("extracts hosted scores from Gemini's candidate response", async () => {
    const harness = createHarness(undefined, hostedConfig());
    fetchSpy = mockHostedFetch((artwork) => {
      const scores = artwork.startsWith("creator")
        ? { topic_relevance: 73, aesthetic: 84 }
        : { topic_relevance: 61, aesthetic: 92 };
      return geminiResponse(scores);
    });

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(result.evaluationResult?.artists).toMatchObject([
      {
        artist_id: creatorId,
        topic_relevance: { raw: null, score_0_to_100: 73 },
        aesthetic: { raw: null, score_0_to_100: 84 },
        combined_score_0_to_100: 78.5,
      },
      {
        artist_id: opponentId,
        topic_relevance: { raw: null, score_0_to_100: 61 },
        aesthetic: { raw: null, score_0_to_100: 92 },
        combined_score_0_to_100: 76.5,
      },
    ]);
  });

  it("maps out-of-order Gemini responses to the artwork's artist", async () => {
    const harness = createHarness(undefined, hostedConfig());
    const completionOrder: string[] = [];
    fetchSpy = mockHostedFetch(async (artwork) => {
      if (artwork === "creator-artwork") {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      completionOrder.push(artwork);
      return geminiResponse(
        artwork === "creator-artwork"
          ? { topic_relevance: 83, aesthetic: 71 }
          : { topic_relevance: 34, aesthetic: 56 },
      );
    });

    const result = await harness.service.requestEvaluation(battleId);

    expect(completionOrder).toEqual(["opponent-artwork", "creator-artwork"]);
    expect(result.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(result.evaluationResult?.artists).toMatchObject([
      {
        artist_id: creatorId,
        topic_relevance: { score_0_to_100: 83 },
        aesthetic: { score_0_to_100: 71 },
      },
      {
        artist_id: opponentId,
        topic_relevance: { score_0_to_100: 34 },
        aesthetic: { score_0_to_100: 56 },
      },
    ]);
  });

  it("uses the Python judge's ties-to-even rounding for hosted scores", async () => {
    const harness = createHarness(undefined, hostedConfig());
    fetchSpy = mockHostedFetch(() =>
      geminiResponse({ topic_relevance: 1.125, aesthetic: 1.125 }),
    );

    const result = await harness.service.requestEvaluation(battleId);
    const evaluation = result.evaluationResult;
    expect(evaluation?.artists).toMatchObject([
      {
        artist_id: creatorId,
        topic_relevance: { score_0_to_100: 1.12 },
        aesthetic: { score_0_to_100: 1.12 },
        combined_score_0_to_100: 1.12,
      },
      {
        artist_id: opponentId,
        topic_relevance: { score_0_to_100: 1.12 },
        aesthetic: { score_0_to_100: 1.12 },
        combined_score_0_to_100: 1.12,
      },
    ]);
  });

  it("rejects malformed or out-of-range hosted score responses", async () => {
    const malformedCases = [
      "{not-json",
      JSON.stringify({ topic_relevance: 70 }),
      JSON.stringify({ topic_relevance: 101, aesthetic: 50 }),
      JSON.stringify({
        topic_relevance: 70,
        aesthetic: 80,
        combined_score: 75,
      }),
    ];

    for (const invalid of malformedCases) {
      const harness = createHarness(undefined, hostedConfig());
      fetchSpy = mockHostedFetch(() =>
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: invalid }] }, finishReason: "STOP" },
            ],
          }),
          { status: 200 },
        ),
      );

      const result = await harness.service.requestEvaluation(battleId);

      expect(result.status).toBe(AiJudgingStatus.FAILED);
      expect(result.evaluationResult).toBeNull();
      expect(result.failureReason).toMatch(
        /Gemini API returned (malformed score JSON|missing or out-of-range scores)/,
      );
      fetchSpy.mockRestore();
      fetchSpy = undefined;
    }
  });

  it("records Gemini quota failures without exposing provider response details", async () => {
    const harness = createHarness(undefined, hostedConfig());
    fetchSpy = mockHostedFetch(
      () =>
        new Response(
          JSON.stringify({
            success: false,
            errors: [{ message: "private token or signed URL" }],
          }),
          { status: 429 },
        ),
    );

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.FAILED);
    expect(result.failureReason).toBe(
      "Gemini API quota or rate limit was reached (HTTP 429)",
    );
    expect(result.failureReason).not.toContain("private token");
    expect(result.failureReason).not.toContain("signed URL");
  });

  it("records Gemini API errors without persisting provider details", async () => {
    const harness = createHarness(undefined, hostedConfig());
    fetchSpy = mockHostedFetch(
      () =>
        new Response(
          JSON.stringify({
            success: false,
            errors: [
              {
                code: 1007,
                message: "private artwork URL and authorization token",
              },
            ],
          }),
          { status: 400 },
        ),
    );

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.FAILED);
    expect(result.failureReason).toBe(
      "Gemini API returned HTTP 400",
    );
    expect(result.failureReason).not.toContain("private artwork");
    expect(result.failureReason).not.toContain("token");
  });

  it("requires Gemini credentials only when hosted judging is selected", async () => {
    const harness = createHarness(undefined, {
      ...hostedConfig(),
      GEMINI_API_KEY: undefined,
    });
    fetchSpy = jest.spyOn(globalThis, "fetch");

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.FAILED);
    expect(result.evaluationResult).toBeNull();
    expect(result.failureReason).toBe(
      "GEMINI_API_KEY is required when AI_JUDGE_PROVIDER=hosted",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("fails safely when Gemini returns no candidate content", async () => {
    const harness = createHarness(undefined, hostedConfig());
    fetchSpy = mockHostedFetch(
      () =>
        new Response(
          JSON.stringify({
            promptFeedback: { blockReason: "SAFETY" },
          }),
          { status: 200 },
        ),
    );

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.FAILED);
    expect(result.failureReason).toBe(
      "Gemini API returned no score response; the image may be unreadable or the prompt may have been blocked",
    );
  });

  it("fails unreadable PNGs without persisting zero scores", async () => {
    const harness = createHarness(undefined, hostedConfig());
    fetchSpy = jest.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).startsWith("https://storage.example/")) {
        return new Response(Buffer.from("not-a-png"), {
          headers: { "content-type": "image/png" },
        });
      }
      return geminiResponse({ topic_relevance: 0, aesthetic: 0 });
    });

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.FAILED);
    expect(result.evaluationResult).toBeNull();
    expect(result.failureReason).toBe(
      "Private artwork is not a readable PNG image",
    );
    expect(fetchSpy.mock.calls.every(([input]) =>
      !String(input).includes("generativelanguage.googleapis.com"),
    )).toBe(true);
  });

  it("records hosted request timeouts through the normal retry flow", async () => {
    const harness = createHarness(undefined, hostedConfig());
    fetchSpy = mockHostedFetch(() => {
      throw new Error("request contained private data");
    });

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.FAILED);
    expect(result.failureReason).toBe(
      "Gemini API timed out or could not be reached",
    );
    expect(result.failureReason).not.toContain("private data");
  });

  it("rejects an unknown provider with a clear configuration failure", async () => {
    const harness = createHarness(undefined, {
      AI_JUDGE_PROVIDER: "remote",
    });
    fetchSpy = jest.spyOn(globalThis, "fetch");

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.FAILED);
    expect(result.failureReason).toBe(
      "AI_JUDGE_PROVIDER must be either local or hosted",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not re-run or overwrite a successful evaluation", async () => {
    const previousEvaluation = { battle_id: battleId, marker: "persisted" };
    const harness = createHarness({
      status: AiJudgingStatus.SUCCEEDED,
      evaluationResult: previousEvaluation,
      evaluatedAt: new Date(),
    });
    fetchSpy = jest.spyOn(globalThis, "fetch");

    const result = await harness.service.requestEvaluation(battleId, true);

    expect(result.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(result.evaluationResult).toEqual(previousEvaluation);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(harness.artworkSubmissions.getJudgeSubmissions).not.toHaveBeenCalled();
    expect(
      harness.artworkSubmissions.archiveSuccessfulSubmissions,
    ).toHaveBeenCalledWith(battleId);
  });

  it("preserves a successful evaluation when permanent artwork storage fails", async () => {
    const harness = createHarness();
    harness.artworkSubmissions.archiveSuccessfulSubmissions.mockRejectedValue(
      new Error("storage conversion failed"),
    );
    fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify(makeEvaluationResponse()), { status: 200 }),
      );

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(result.failureReason).toBeNull();
    expect(result.evaluationResult).toMatchObject({
      artists: expect.arrayContaining([
        expect.objectContaining({ artist_id: creatorId }),
        expect.objectContaining({ artist_id: opponentId }),
      ]),
      artwork_storage: { status: "PENDING" },
    });
  });

  it("records failures and supports an explicit retry", async () => {
    const harness = createHarness();
    fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(makeEvaluationResponse()), { status: 200 }),
      );

    const failed = await harness.service.requestEvaluation(battleId);
    expect(failed.status).toBe(AiJudgingStatus.FAILED);
    expect(failed.failureReason).toBe("AI Judge service returned HTTP 503");

    const retried = await harness.service.requestEvaluation(battleId, true);
    expect(retried.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(retried.attemptCount).toBe(2);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("persists a sanitized FastAPI error detail without URLs or credentials", async () => {
    const harness = createHarness();
    fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          detail:
            "Could not read https://storage.example/object?token=signed-secret with api_key=api-secret and sb_secret_private",
        }),
        { status: 502 },
      ),
    );

    const result = await harness.service.requestEvaluation(battleId);

    expect(result.status).toBe(AiJudgingStatus.FAILED);
    expect(result.failureReason).toBe(
      "AI Judge service returned HTTP 502: Could not read [redacted URL] with api_key=[redacted] and [redacted key]",
    );
    expect(result.failureReason).not.toContain("signed-secret");
    expect(result.failureReason).not.toContain("api-secret");
    expect(result.failureReason).not.toContain("sb_secret_private");
  });

  it("does not start a concurrent attempt while one is already processing", async () => {
    const harness = createHarness({
      status: AiJudgingStatus.PROCESSING,
      attemptCount: 1,
      attemptStartedAt: new Date(),
      failureReason: null,
    });
    fetchSpy = jest.spyOn(globalThis, "fetch");

    const result = await harness.service.requestEvaluation(battleId, true);

    expect(result.status).toBe(AiJudgingStatus.PROCESSING);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not duplicate a retry while the first provider call is in progress", async () => {
    const harness = createHarness(
      { status: AiJudgingStatus.FAILED },
      hostedConfig(),
    );
    fetchSpy = mockHostedFetch(() =>
      geminiResponse({ topic_relevance: 70, aesthetic: 80 }),
    );

    let releaseSubmissions!: (value: typeof harness.signedSubmissions) => void;
    let notifyStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      notifyStarted = resolve;
    });
    const pendingSubmissions = new Promise<typeof harness.signedSubmissions>(
      (resolve) => {
        releaseSubmissions = resolve;
      },
    );
    harness.artworkSubmissions.getJudgeSubmissions.mockImplementation(() => {
      notifyStarted();
      return pendingSubmissions;
    });

    const firstRetry = harness.service.requestEvaluation(battleId, true);
    await started;
    const duplicateRetry = await harness.service.requestEvaluation(
      battleId,
      true,
    );
    expect(duplicateRetry.status).toBe(AiJudgingStatus.PROCESSING);
    expect(harness.artworkSubmissions.getJudgeSubmissions).toHaveBeenCalledTimes(
      1,
    );

    releaseSubmissions(harness.signedSubmissions);
    const completedRetry = await firstRetry;
    expect(completedRetry.status).toBe(AiJudgingStatus.SUCCEEDED);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });
});
