import {
  Controller,
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  Get,
  Headers,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FileInterceptor } from "@nestjs/platform-express";
import { timingSafeEqual } from "crypto";
import { Response } from "express";
import { MulterError } from "multer";
import { CurrentArtist } from "../auth/decorators/current-artist.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { ArtworkSubmissionsService, MAX_ARTWORK_FILE_BYTES } from "./artwork-submissions.service";
import { AiJudgingService } from "./ai-judging.service";
import { AudienceVotingService } from "../voting/audience-voting.service";

@Catch(MulterError)
class ArtworkUploadExceptionFilter implements ExceptionFilter {
  catch(error: MulterError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const tooLarge = error.code === "LIMIT_FILE_SIZE";
    response.status(tooLarge ? HttpStatus.PAYLOAD_TOO_LARGE : HttpStatus.BAD_REQUEST).json({
      statusCode: tooLarge
        ? HttpStatus.PAYLOAD_TOO_LARGE
        : HttpStatus.BAD_REQUEST,
      message: tooLarge
        ? "Artwork must be 10 MB or smaller"
        : "Artwork upload is invalid",
      error: tooLarge ? "Payload Too Large" : "Bad Request",
    });
  }
}

@Controller()
export class ArtworkSubmissionsController {
  private readonly logger = new Logger(ArtworkSubmissionsController.name);

  constructor(
    private readonly submissions: ArtworkSubmissionsService,
    private readonly config: ConfigService,
    private readonly aiJudging: AiJudgingService,
    private readonly audienceVoting: AudienceVotingService,
  ) { }

  @Post("battles/:id/submissions")
  @UseGuards(JwtAuthGuard)
  @UseFilters(ArtworkUploadExceptionFilter)
  @UseInterceptors(
    FileInterceptor("artwork", {
      limits: { fileSize: MAX_ARTWORK_FILE_BYTES, files: 1 },
    }),
  )
  async submit(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const result = await this.submissions.submit(battleId, artist, file);
    if (result.readyForJudging) {
      void this.aiJudging.requestEvaluation(battleId).catch((error: unknown) => {
        this.logger.error(
          `Could not start AI judging for battle ${battleId}`,
          error instanceof Error ? error.stack : undefined,
        );
      });
      void this.audienceVoting.processBattle(battleId).catch((error: unknown) => {
        this.logger.error(
          `Could not start audience voting for battle ${battleId}`,
          error instanceof Error ? error.stack : undefined,
        );
      });
    }
    return result;
  }

  @Get("battles/:id/submissions")
  @UseGuards(JwtAuthGuard)
  getStatus(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
  ) {
    return this.submissions.getStatus(battleId, artist);
  }

  @Get("battles/:id/judging")
  @UseGuards(JwtAuthGuard)
  async getJudgingStatus(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
  ) {
    const battleStatus = await this.submissions.assertCanViewJudgingStatus(
      battleId,
      artist,
    );
    const status = await this.aiJudging.getStatus(battleId);
    return battleStatus === "COMPLETED"
      ? status
      : { ...status, evaluationResult: null };
  }

  @Post("battles/:id/judging/retry")
  @UseGuards(JwtAuthGuard)
  async retryJudging(
    @Param("id", ParseUUIDPipe) battleId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
  ) {
    await this.submissions.getStatus(battleId, artist);
    await this.aiJudging.requestEvaluation(battleId, true);
    const battleStatus = await this.submissions.getStatus(battleId, artist);
    const status = await this.aiJudging.getStatus(battleId);
    return battleStatus.status === "COMPLETED"
      ? status
      : { ...status, evaluationResult: null };
  }

  @Get("battles/:id/submissions/:artistId/artwork")
  @UseGuards(JwtAuthGuard)
  getParticipantArtwork(
    @Param("id", ParseUUIDPipe) battleId: string,
    @Param("artistId", ParseUUIDPipe) artistId: string,
    @CurrentArtist() artist: AuthenticatedArtist,
  ) {
    return this.submissions.getParticipantArtworkUrl(
      battleId,
      artistId,
      artist,
    );
  }

  @Get("internal/battles/:id/submissions")
  getJudgeSubmissions(
    @Param("id", ParseUUIDPipe) battleId: string,
    @Headers("x-ai-judge-api-key") apiKey?: string,
  ) {
    this.assertAiJudgeKey(apiKey);
    return this.submissions.getJudgeSubmissions(battleId);
  }

  private assertAiJudgeKey(apiKey?: string): void {
    const expected = this.config.get<string>("AI_JUDGE_API_KEY");
    if (!expected || !apiKey) {
      throw new UnauthorizedException("AI Judge service authorization is required");
    }

    const receivedBytes = Buffer.from(apiKey);
    const expectedBytes = Buffer.from(expected);
    if (
      receivedBytes.length !== expectedBytes.length ||
      !timingSafeEqual(receivedBytes, expectedBytes)
    ) {
      throw new UnauthorizedException("AI Judge service authorization is invalid");
    }
  }
}
