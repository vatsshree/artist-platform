import { IsUUID } from "class-validator";

export class CastAudienceVoteDto {
  @IsUUID()
  artistId!: string;
}
