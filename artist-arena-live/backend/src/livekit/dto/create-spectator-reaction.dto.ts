import { IsEnum } from "class-validator";
import { SpectatorReaction } from "../live-session.enums";

export class CreateSpectatorReactionDto {
  @IsEnum(SpectatorReaction)
  reaction!: SpectatorReaction;
}
