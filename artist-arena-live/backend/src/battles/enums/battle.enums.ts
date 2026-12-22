export enum BattleCategory {
  HAND_DRAWN = "HAND_DRAWN",
  DIGITAL_ART = "DIGITAL_ART",
}

export enum CompetitionFormat {
  CAMERA = "CAMERA",
  SCREEN_SHARE = "SCREEN_SHARE",
}

export enum BattleStatus {
  OPEN = "OPEN",
  ACCEPTED = "ACCEPTED",
  READY = "READY",
  LIVE = "LIVE",
  SUBMISSION = "SUBMISSION",
  READY_FOR_JUDGING = "READY_FOR_JUDGING",
  AUDIENCE_VOTING = "AUDIENCE_VOTING",
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED",
}

export enum BattleTopicMode {
  CUSTOM = "CUSTOM",
  EXISTING = "EXISTING",
  RANDOM = "RANDOM",
}

export const BATTLE_DURATION_OPTIONS = [5, 10, 15, 20, 25, 30] as const;
export type BattleDurationMinutes = (typeof BATTLE_DURATION_OPTIONS)[number];

export enum BattleParticipantRole {
  CREATOR = "CREATOR",
  OPPONENT = "OPPONENT",
}

export enum BattleParticipantStatus {
  JOINED = "JOINED",
  WITHDRAWN = "WITHDRAWN",
}
