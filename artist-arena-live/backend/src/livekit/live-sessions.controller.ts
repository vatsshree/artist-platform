import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  RawBodyRequest,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { Request } from "express";
import { CurrentArtist } from "../auth/decorators/current-artist.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { LiveKitService } from "./livekit.service";
import { LiveSessionsService } from "./live-sessions.service";
import { CreateSpectatorReactionDto } from "./dto/create-spectator-reaction.dto";

@Controller()
export class LiveSessionsController {
  constructor(
    private readonly sessions: LiveSessionsService,
    private readonly liveKit: LiveKitService,
  ) { }

  @Get("live-battles")
  listLivePublicBattles() {
    return this.sessions.listLivePublicBattles();
  }

  @Post("battles/:id/start")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  start(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
  ) {
    return this.sessions.start(battleId, artist);
  }

  @Post("battles/:id/live-token")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  getArtistToken(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
  ) {
    return this.sessions.getArtistToken(battleId, artist);
  }

  @Post("battles/:id/ready")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  markReady(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
  ) {
    return this.sessions.markReady(battleId, artist);
  }

  @Get("battles/:id/competition-state")
  getCompetitionState(@Param("id", ParseUUIDPipe) battleId: string) {
    return this.sessions.getCompetitionState(battleId);
  }

  @Post("battles/:id/spectator-token")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  getSpectatorToken(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
  ) {
    return this.sessions.getSpectatorToken(battleId, artist);
  }

  @Post("battles/:id/reactions")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  react(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
    @Body() dto: CreateSpectatorReactionDto,
  ) {
    return this.sessions.react(battleId, artist, dto.reaction);
  }

  @Get("battles/:id/live-session")
  getSession(@Param("id", ParseUUIDPipe) battleId: string) {
    return this.sessions.getSession(battleId);
  }

  @Post("livekit/webhook")
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers("authorization") authorization?: string,
  ): Promise<{ received: true }> {
    if (!request.rawBody) {
      throw new BadRequestException("LiveKit webhook body is unavailable");
    }
    if (!authorization) {
      throw new UnauthorizedException("LiveKit webhook authorization is required");
    }

    let event;
    try {
      event = await this.liveKit.verifyWebhook(
        request.rawBody.toString("utf8"),
        authorization,
      );
    } catch {
      throw new UnauthorizedException("Invalid LiveKit webhook signature");
    }

    await this.sessions.handleWebhook(event);
    return { received: true };
  }
}
