import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { timingSafeEqual } from "crypto";
import { CurrentArtist } from "../auth/decorators/current-artist.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { AudienceVotingService } from "./audience-voting.service";
import { CastAudienceVoteDto } from "./dto/cast-audience-vote.dto";
import { SimulateAudienceVotesDto } from "./dto/simulate-audience-votes.dto";

@Controller()
export class AudienceVotingController {
  constructor(private readonly voting: AudienceVotingService) { }

  @Get("battles/:id/audience-voting")
  @UseGuards(JwtAuthGuard)
  getStatus(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
  ) {
    return this.voting.getStatus(battleId, artist);
  }

  @Post("battles/:id/audience-votes")
  @UseGuards(JwtAuthGuard)
  castVote(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
    @Body() dto: CastAudienceVoteDto,
  ) {
    return this.voting.castVote(battleId, dto.artistId, artist);
  }
}

@Controller()
export class AudienceVoteSimulatorController {
  constructor(
    private readonly voting: AudienceVotingService,
    private readonly config: ConfigService,
  ) { }

  @Post("internal/dev/battles/:id/audience-votes/simulate")
  simulate(
    @Param("id", ParseUUIDPipe) battleId: string,
    @Body() dto: SimulateAudienceVotesDto,
    @Headers("x-audience-vote-simulator-key") key?: string,
  ) {
    this.assertSimulatorKey(key);
    return this.voting.runSimulation(battleId, dto);
  }

  private assertSimulatorKey(key?: string): void {
    if (
      this.config.get<string>("NODE_ENV") !== "development" ||
      this.config.get<string>("ENABLE_AUDIENCE_VOTE_SIMULATOR") !== "true"
    ) {
      throw new UnauthorizedException("Development vote simulator is disabled");
    }
    const expected = this.config.get<string>("AUDIENCE_VOTE_SIMULATOR_KEY");
    if (!expected || !key) {
      throw new UnauthorizedException(
        "Development vote simulator authorization is required",
      );
    }
    const received = Buffer.from(key);
    const configured = Buffer.from(expected);
    if (
      received.length !== configured.length ||
      !timingSafeEqual(received, configured)
    ) {
      throw new UnauthorizedException(
        "Development vote simulator authorization is invalid",
      );
    }
  }
}
