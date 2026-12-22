import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { CurrentArtist } from "../auth/decorators/current-artist.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { BattlesService } from "./battle.service";
import { CreateBattleDto } from "./dto/create-battle.dto";
import { ListBattlesQueryDto, MyBattlesQueryDto } from "./dto/list-battles-query.dto";

@Controller("battles")
export class BattlesController {
  constructor(private readonly battlesService: BattlesService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  create(
    @CurrentArtist() artist: AuthenticatedArtist,
    @Body() dto: CreateBattleDto,
  ) {
    return this.battlesService.create(artist.id, dto);
  }

  @Get("topics")
  listTopics() {
    return this.battlesService.listTopics();
  }

  @Get()
  listOpen(@Query() query: ListBattlesQueryDto) {
    return this.battlesService.listOpen(query);
  }

  @Get("my")
  @UseGuards(JwtAuthGuard)
  listMine(
    @CurrentArtist() artist: AuthenticatedArtist,
    @Query() query: MyBattlesQueryDto,
  ) {
    return this.battlesService.findMine(artist.id, query);
  }

  @Get(":id")
  findOne(@Param("id", ParseUUIDPipe) id: string) {
    return this.battlesService.findOne(id);
  }

  @Post(":id/accept")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentArtist() artist: AuthenticatedArtist,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.battlesService.accept(id, artist.id);
  }

  @Post(":id/cancel")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentArtist() artist: AuthenticatedArtist,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.battlesService.cancel(id, artist.id);
  }

  @Post(":id/withdraw")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  withdraw(
    @CurrentArtist() artist: AuthenticatedArtist,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.battlesService.withdraw(id, artist.id);
  }
}
