import type {
  ArtistUser,
  Battle,
  BattleReactionEvent,
  BattleCategory,
  BattleDetails,
  BattleStatus,
  CompetitionState,
  ArtworkSubmissionResult,
  ArtworkSubmissionStatus,
  AudienceVotingState,
  AiJudgingStatus,
  CreateBattleRequest,
  LiveBattle,
  LiveKitTokenResponse,
  LiveSessionSummary,
  ParticipantArtworkUrl,
  SpectatorReaction,
} from "@/types/arena";

const backendUrl = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3003").replace(
  /\/+$/,
  "",
);
const artistArenaApiUrl = (
  process.env.NEXT_PUBLIC_ARTIST_ARENA_API_URL ?? "http://localhost:5000/api"
).replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let unauthorizedHandler: (() => void) | undefined;

export function registerUnauthorizedHandler(handler: () => void): () => void {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = undefined;
    }
  };
}

function getErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === "object" && payload !== null && "message" in payload) {
    const message = payload.message;
    if (Array.isArray(message)) {
      return message.filter((item): item is string => typeof item === "string").join(", ");
    }
    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }
  return fallback;
}

async function request<T>(
  baseUrl: string,
  path: string,
  options: RequestInit = {},
  token?: string,
  clearAuthOnUnauthorized = false,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (
    options.body &&
    !(typeof FormData !== "undefined" && options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers,
      cache: options.cache ?? "no-store",
    });
  } catch {
    throw new ApiError(
      `Server Starting (cold start state).Wait for few seconds and try reloading the page.`,
      0,
    );
  }

  const responseText = await response.text();
  let payload: unknown;
  try {
    payload = responseText ? JSON.parse(responseText) : undefined;
  } catch {
    payload = responseText;
  }

  if (!response.ok) {
    if (response.status === 401 && clearAuthOnUnauthorized) {
      unauthorizedHandler?.();
    }
    throw new ApiError(
      getErrorMessage(payload, `Request failed (${response.status})`),
      response.status,
    );
  }

  return payload as T;
}

export function loginWithArtistArena(credentials: {
  email: string;
  password: string;
}): Promise<{ accessToken: string; user: ArtistUser }> {
  return request(artistArenaApiUrl, "/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });
}

export function getArtistArenaUser(token: string): Promise<ArtistUser> {
  return request(artistArenaApiUrl, "/auth/me", {}, token);
}

export function listBattles(filters: {
  status?: BattleStatus;
  category?: BattleCategory;
  limit?: number;
  offset?: number;
} = {}): Promise<Battle[]> {
  const query = new URLSearchParams();
  if (filters.status) query.set("status", filters.status);
  if (filters.category) query.set("category", filters.category);
  if (filters.limit !== undefined) query.set("limit", String(filters.limit));
  if (filters.offset !== undefined) query.set("offset", String(filters.offset));
  const suffix = query.size ? `?${query.toString()}` : "";
  return request(backendUrl, `/battles${suffix}`);
}

export function listMyBattles(
  token: string,
  filters: {
    view?: "all" | "created" | "joined";
    status?: BattleStatus;
    category?: BattleCategory;
    limit?: number;
    offset?: number;
  } = {},
): Promise<Battle[]> {
  const query = new URLSearchParams();
  if (filters.view) query.set("view", filters.view);
  if (filters.status) query.set("status", filters.status);
  if (filters.category) query.set("category", filters.category);
  if (filters.limit !== undefined) query.set("limit", String(filters.limit));
  if (filters.offset !== undefined) query.set("offset", String(filters.offset));
  const suffix = query.size ? `?${query.toString()}` : "";
  return request(backendUrl, `/battles/my${suffix}`, {}, token, true);
}

export function getBattle(id: string): Promise<BattleDetails> {
  return request(backendUrl, `/battles/${encodeURIComponent(id)}`);
}

export function createBattle(
  token: string,
  battle: CreateBattleRequest,
): Promise<Battle> {
  return request(
    backendUrl,
    "/battles",
    { method: "POST", body: JSON.stringify(battle) },
    token,
    true,
  );
}

export function listBattleTopics(): Promise<string[]> {
  return request(backendUrl, "/battles/topics");
}

export function getCompetitionState(id: string): Promise<CompetitionState> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(id)}/competition-state`,
  );
}

export function getArtworkSubmissionStatus(
  token: string,
  battleId: string,
): Promise<ArtworkSubmissionStatus> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(battleId)}/submissions`,
    {},
    token,
    true,
  );
}

export function getAiJudgingStatus(
  token: string,
  battleId: string,
): Promise<AiJudgingStatus> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(battleId)}/judging`,
    {},
    token,
    true,
  );
}

export function getAudienceVotingStatus(
  token: string,
  battleId: string,
): Promise<AudienceVotingState> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(battleId)}/audience-voting`,
    {},
    token,
    true,
  );
}

export function castAudienceVote(
  token: string,
  battleId: string,
  artistId: string,
): Promise<{ battleId: string; accepted: true }> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(battleId)}/audience-votes`,
    { method: "POST", body: JSON.stringify({ artistId }) },
    token,
    true,
  );
}

export function retryAiJudging(
  token: string,
  battleId: string,
): Promise<AiJudgingStatus> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(battleId)}/judging/retry`,
    { method: "POST" },
    token,
    true,
  );
}

export function getParticipantArtworkUrl(
  token: string,
  battleId: string,
  artistId: string,
): Promise<ParticipantArtworkUrl> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(battleId)}/submissions/${encodeURIComponent(artistId)}/artwork`,
    {},
    token,
    true,
  );
}

export function submitBattleArtwork(
  token: string,
  battleId: string,
  file: File,
): Promise<ArtworkSubmissionResult> {
  const formData = new FormData();
  formData.append("artwork", file);
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(battleId)}/submissions`,
    { method: "POST", body: formData },
    token,
    true,
  );
}

export function markBattleReady(
  token: string,
  id: string,
): Promise<CompetitionState> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(id)}/ready`,
    { method: "POST" },
    token,
    true,
  );
}

export function getLiveArenaSocketUrl(): string {
  return `${backendUrl}/live-arena`;
}

export function acceptBattle(token: string, id: string): Promise<Battle> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(id)}/accept`,
    { method: "POST" },
    token,
    true,
  );
}

export function cancelBattle(token: string, id: string): Promise<Battle> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(id)}/cancel`,
    { method: "POST" },
    token,
    true,
  );
}

export function withdrawFromBattle(token: string, id: string): Promise<Battle> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(id)}/withdraw`,
    { method: "POST" },
    token,
    true,
  );
}

export function startLiveBattle(
  token: string,
  id: string,
): Promise<LiveSessionSummary> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(id)}/start`,
    { method: "POST" },
    token,
    true,
  );
}

export function getArtistLiveToken(
  token: string,
  id: string,
): Promise<LiveKitTokenResponse> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(id)}/live-token`,
    { method: "POST" },
    token,
    true,
  );
}

export function getSpectatorLiveToken(
  token: string,
  id: string,
): Promise<LiveKitTokenResponse> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(id)}/spectator-token`,
    { method: "POST" },
    token,
    true,
  );
}

export function sendSpectatorReaction(
  token: string,
  battleId: string,
  reaction: SpectatorReaction,
): Promise<BattleReactionEvent> {
  return request(
    backendUrl,
    `/battles/${encodeURIComponent(battleId)}/reactions`,
    {
      method: "POST",
      body: JSON.stringify({ reaction }),
    },
    token,
    true,
  );
}

export function listLiveBattles(): Promise<LiveBattle[]> {
  return request(backendUrl, "/live-battles");
}
