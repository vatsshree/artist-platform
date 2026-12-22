import { ConfigService } from "@nestjs/config";
import { getNumericConfig } from "./configuration";
import { BATTLE_DURATION_OPTIONS } from "../battles/enums/battle.enums";

export function getMaxCompetitionDurationMinutes(
  config: ConfigService,
): number {
  const duration = getNumericConfig(
    config,
    "MAX_COMPETITION_DURATION_MINUTES",
    30,
  );
  if (!(BATTLE_DURATION_OPTIONS as readonly number[]).includes(duration)) {
    throw new Error(
      "MAX_COMPETITION_DURATION_MINUTES must be one of 5, 10, 15, 20, 25, or 30",
    );
  }
  return duration;
}

export function getSubmissionDurationMinutes(config: ConfigService): number {
  const duration = getNumericConfig(config, "SUBMISSION_DURATION_MINUTES", 5);
  if (duration > 60) {
    throw new Error("SUBMISSION_DURATION_MINUTES must not exceed 60");
  }
  return duration;
}
