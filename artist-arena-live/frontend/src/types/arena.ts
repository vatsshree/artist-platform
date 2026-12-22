export interface ArtistUser {
  id: string;
  username: string;
  email: string;
  bio?: string;
  avatarUrl?: string;
}

export type BattleCategory = "HAND_DRAWN" | "DIGITAL_ART";
export type CompetitionFormat = "CAMERA" | "SCREEN_SHARE";
export type BattleStatus =
  | "OPEN"
  | "ACCEPTED"
  | "READY"
  | "LIVE"
  | "SUBMISSION"
  | "READY_FOR_JUDGING"
  | "AUDIENCE_VOTING"
  | "COMPLETED"
  | "CANCELLED";
export type AudienceVotingStatus =
  | "NOT_STARTED"
  | "PENDING"
  | "OPEN"
  | "CLOSED"
  | "NOT_HELD";
export type AudienceOutcome =
  | "ARTIST_A_WINS"
  | "ARTIST_B_WINS"
  | "TIE"
  | "INSUFFICIENT_VOTES"
  | "NOT_HELD";
export type BattleParticipantRole = "CREATOR" | "OPPONENT";
export type BattleParticipantStatus = "JOINED" | "WITHDRAWN";
export type BattleTopicMode = "CUSTOM" | "EXISTING" | "RANDOM";
export type BattleDurationMinutes = 5 | 10 | 15 | 20 | 25 | 30;
export type SpectatorReaction = "HEART" | "THUMBS_UP";
export type CompetitionPhase =
  | "WAITING_FOR_LIVE_SESSION"
  | "WAITING_FOR_READY"
  | "COMPETITION"
  | "SUBMISSION"
  | "READY_FOR_JUDGING"
  | "AUDIENCE_VOTING"
  | "COMPLETED";

export interface CreateBattleRequest {
  title: string;
  topicMode: BattleTopicMode;
  description?: string;
  existingTopic?: string;
  category: BattleCategory;
  durationMinutes: BattleDurationMinutes;
  competitionFormat: CompetitionFormat;
  entryRequirements?: string;
}

export interface Battle {
  id: string;
  creatorUserId: string;
  title: string;
  description: string | null;
  category: BattleCategory;
  durationMinutes: BattleDurationMinutes | 60;
  competitionFormat: CompetitionFormat;
  entryRequirements: string | null;
  status: BattleStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BattleParticipant {
  id: string;
  battleId: string;
  userId: string;
  username: string;
  role: BattleParticipantRole;
  status: BattleParticipantStatus;
  joinedAt: string;
}

export interface BattleDetails extends Battle {
  participants: BattleParticipant[];
}

export interface CompetitionState {
  battleId: string;
  status: BattleStatus;
  phase: CompetitionPhase;
  topic: string | null;
  durationMinutes: number | null;
  submissionDurationMinutes: number | null;
  readiness: {
    creator: boolean;
    opponent: boolean;
    creatorReadyAt: string | null;
    opponentReadyAt: string | null;
  };
  competitionStartedAt: string | null;
  competitionEndsAt: string | null;
  competitionRemainingSeconds: number | null;
  submissionStartedAt: string | null;
  submissionDeadlineAt: string | null;
  submissionRemainingSeconds: number | null;
  sessionId: string | null;
  serverTime: string;
}

export interface ArtworkSubmissionStatus {
  battleId: string;
  status: BattleStatus;
  phase: CompetitionPhase;
  deadlineAt: string | null;
  remainingSeconds: number | null;
  serverTime: string;
  readyForJudging: boolean;
  submissions: {
    artistId: string;
    role: BattleParticipantRole;
    submitted: boolean;
    submittedAt: string | null;
  }[];
}

export interface ArtworkSubmissionResult {
  battleId: string;
  artistId: string;
  role: BattleParticipantRole;
  submittedAt: string;
  submissionsCount: number;
  readyForJudging: boolean;
  status: BattleStatus;
}

export interface AiScoreValue {
  raw: number | null;
  score_0_to_100: number;
}

export interface AiJudgeMetadata {
  provider: "local" | "hosted";
  model_identifier: string;
  scoring_method_version: string;
  label: string;
}

export interface AiArtistEvaluation {
  artist_id: string;
  topic_relevance: AiScoreValue;
  aesthetic: AiScoreValue;
  combined_score_0_to_100: number;
}

export interface AiEvaluationBreakdown {
  battle_id: string;
  topic: string;
  status: "SUCCEEDED";
  artists: AiArtistEvaluation[];
  weights: Record<string, number>;
  models: Record<string, unknown>;
  normalization?: Record<string, string>;
  judge?: AiJudgeMetadata;
  evaluated_at: string;
  inference_time_ms?: number;
  artwork_storage?: {
    status: "PENDING" | "CLEANUP_PENDING" | "READY";
    paths: {
      artist_id: string;
      storage_path: string;
    }[];
  };
}

export interface AiJudgingStatus {
  battleId: string;
  status: "PROCESSING" | "FAILED" | "SUCCEEDED" | "NOT_STARTED";
  attemptCount: number;
  failureReason: string | null;
  evaluationResult: AiEvaluationBreakdown | null;
  evaluatedAt: string | null;
}

export interface ParticipantArtworkUrl {
  battleId: string;
  artistId: string;
  url: string;
  expiresInSeconds: number;
}

export interface AudienceVotingState {
  battleId: string;
  status: AudienceVotingStatus;
  deadlineAt: string | null;
  remainingSeconds: number | null;
  serverTime: string;
  alreadyVoted: boolean;
  results: {
    artistAId: string;
    artistBId: string;
    artistAVotes: number;
    artistBVotes: number;
    artistAPercentage: number;
    artistBPercentage: number;
    totalValidVotes: number;
    outcome: AudienceOutcome | null;
  } | null;
}

export interface BattleReactionEvent {
  battleId: string;
  sessionId: string;
  reaction: SpectatorReaction;
  reactionId: string;
  sentAt: string;
}

export type LiveSessionStatus =
  | "STARTING"
  | "LIVE"
  | "ENDING"
  | "ENDED"
  | "FAILED";

export interface LiveSessionSummary {
  sessionId: string;
  battleId: string;
  roomName: string;
  status: LiveSessionStatus;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
}

export interface LiveBattle extends Battle {
  liveSession: LiveSessionSummary;
  competitionState: CompetitionState;
}

export interface LiveKitTokenResponse {
  token: string;
  identity: string;
  expiresAt: string;
  serverUrl: string;
  battleId: string;
  sessionId: string;
  role: BattleParticipantRole | "SPECTATOR";
}
