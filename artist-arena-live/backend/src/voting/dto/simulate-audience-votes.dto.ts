import { IsEnum, IsInt, Max, Min } from "class-validator";
import { AudienceVoteScenario } from "../audience-voting.enums";

export class SimulateAudienceVotesDto {
  @IsEnum(AudienceVoteScenario)
  scenario!: AudienceVoteScenario;

  @IsInt()
  @Min(0)
  @Max(100)
  artistAVotes!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  artistBVotes!: number;
}
