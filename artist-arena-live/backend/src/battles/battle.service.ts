import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectDataSource } from "@nestjs/typeorm";
import {
  DataSource,
  EntityManager,
  In,
  QueryFailedError,
  Repository,
} from "typeorm";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { LIVE_ARENA_SCHEMA } from "../database/database.constants";
import {
  assertNoOtherActiveBattle,
  lockArtistActiveBattleSlots,
} from "./active-battle-participation";
import { BattleParticipantEntity } from "./entities/battle-participant.entity";
import { BattleEntity } from "./entities/battle.entity";
import { LiveSessionEntity } from "../livekit/entities/live-session.entity";
import { LiveSessionStatus } from "../livekit/live-session.enums";
import { CreateBattleDto } from "./dto/create-battle.dto";
import {
  BattleParticipantRole,
  BattleParticipantStatus,
  BattleStatus,
  BattleTopicMode,
} from "./enums/battle.enums";
import { ListBattlesQueryDto, MyBattlesQueryDto } from "./dto/list-battles-query.dto";
import { getMaxCompetitionDurationMinutes } from "../config/competition.configuration";

@Injectable()
export class BattlesService {
  private readonly maxCompetitionDurationMinutes: number;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    config: ConfigService,
  ) {
    this.maxCompetitionDurationMinutes =
      getMaxCompetitionDurationMinutes(config);
  }

  async create(artistId: string, dto: CreateBattleDto): Promise<BattleEntity> {
    if (dto.durationMinutes > this.maxCompetitionDurationMinutes) {
      throw new BadRequestException(
        `Battle duration cannot exceed ${this.maxCompetitionDurationMinutes} minutes`,
      );
    }

    return this.inTransaction(async (manager) => {
      const battles = manager.getRepository(BattleEntity);
      const participants = manager.getRepository(BattleParticipantEntity);
      await lockArtistActiveBattleSlots(manager, [artistId]);
      await assertNoOtherActiveBattle(manager, artistId);
      const description = await this.resolveDescription(manager, dto);
      const battle = battles.create({
        creatorUserId: artistId,
        title: dto.title,
        description,
        category: dto.category,
        durationMinutes: dto.durationMinutes,
        competitionFormat: dto.competitionFormat,
        entryRequirements: dto.entryRequirements ?? null,
        status: BattleStatus.OPEN,
      });

      await battles.save(battle);
      await participants.save(
        participants.create({
          battleId: battle.id,
          userId: artistId,
          role: BattleParticipantRole.CREATOR,
          status: BattleParticipantStatus.JOINED,
          joinedAt: new Date(),
        }),
      );

      return battle;
    });
  }

  async listTopics(): Promise<string[]> {
    const topics = await this.dataSource.query<{ description: string }[]>(
      `SELECT DISTINCT "description"
       FROM "${LIVE_ARENA_SCHEMA}"."battles"
       WHERE "description" IS NOT NULL AND btrim("description") <> ''
       ORDER BY "description" ASC`,
    );
    return topics.map((topic) => topic.description);
  }

  async listOpen(query: ListBattlesQueryDto): Promise<BattleEntity[]> {
    return this.dataSource.getRepository(BattleEntity).find({
      where: {
        status: query.status ?? BattleStatus.OPEN,
        ...(query.category ? { category: query.category } : {}),
      },
      order: { createdAt: "DESC", id: "DESC" },
      take: query.limit ?? 100,
      skip: query.offset ?? 0,
    });
  }

  async findOne(
    id: string,
  ): Promise<
    BattleEntity & {
      participants: (BattleParticipantEntity & { username: string })[];
    }
  > {
    const battles = this.dataSource.getRepository(BattleEntity);
    const battle = await battles.findOne({ where: { id } });

    if (!battle) {
      throw new NotFoundException("Battle not found");
    }

    const participants = await this.dataSource.query<
      (BattleParticipantEntity & { username: string })[]
    >(
      `SELECT participant.id,
              participant.battle_id AS "battleId",
              participant.user_id AS "userId",
              participant.role,
              participant.status,
              participant.joined_at AS "joinedAt",
              artist.username
       FROM "${LIVE_ARENA_SCHEMA}"."battle_participants" participant
       INNER JOIN "public"."users" artist
         ON artist.id = participant.user_id
       WHERE participant.battle_id = $1
       ORDER BY participant.joined_at ASC`,
      [id],
    );

    return { ...battle, participants };
  }

  async findMine(
    artistId: string,
    query: MyBattlesQueryDto,
  ): Promise<BattleEntity[]> {
    const view = query.view ?? "all";
    const battles = this.dataSource
      .getRepository(BattleEntity)
      .createQueryBuilder("battle");

    if (view === "created") {
      battles.where("battle.creatorUserId = :artistId", { artistId });
    } else {
      battles.leftJoin(
        BattleParticipantEntity,
        "participant",
        `"participant"."battle_id" = "battle"."id"
          AND "participant"."user_id" = :artistId
          AND "participant"."status" = :participantStatus`,
        {
          artistId,
          participantStatus: BattleParticipantStatus.JOINED,
        },
      );

      if (view === "joined") {
        battles
          .andWhere('"participant"."role" = :role', {
            role: BattleParticipantRole.OPPONENT,
          })
          .andWhere('"participant"."id" IS NOT NULL');
      } else {
        battles.where(
          "(battle.creatorUserId = :artistId OR \"participant\".\"id\" IS NOT NULL)",
          { artistId },
        );
      }
    }

    if (query.status) {
      battles.andWhere("battle.status = :status", { status: query.status });
    }
    if (query.category) {
      battles.andWhere("battle.category = :category", {
        category: query.category,
      });
    }

    return battles
      .orderBy("battle.createdAt", "DESC")
      .addOrderBy("battle.id", "DESC")
      .take(query.limit ?? 100)
      .skip(query.offset ?? 0)
      .getMany();
  }

  async accept(id: string, artistId: string): Promise<BattleEntity> {
    return this.inTransaction(async (manager) => {
      const battleRepository = manager.getRepository(BattleEntity);
      const participantRepository = manager.getRepository(BattleParticipantEntity);
      const battle = await this.findLockedBattle(battleRepository, id);

      if (battle.creatorUserId === artistId) {
        throw new ConflictException("The creator cannot accept their own battle");
      }
      if (battle.status !== BattleStatus.OPEN) {
        throw new ConflictException("Battle is no longer open");
      }

      const existingParticipation = await participantRepository.findOne({
        where: { battleId: id, userId: artistId },
      });
      if (existingParticipation) {
        throw new ConflictException("You have already participated in this battle");
      }

      await lockArtistActiveBattleSlots(manager, [
        artistId,
        battle.creatorUserId,
      ]);
      await assertNoOtherActiveBattle(manager, artistId);
      await assertNoOtherActiveBattle(manager, battle.creatorUserId, id);

      await participantRepository.save(
        participantRepository.create({
          battleId: id,
          userId: artistId,
          role: BattleParticipantRole.OPPONENT,
          status: BattleParticipantStatus.JOINED,
          joinedAt: new Date(),
        }),
      );
      battle.status = BattleStatus.ACCEPTED;
      return battleRepository.save(battle);
    });
  }

  async cancel(id: string, artistId: string): Promise<BattleEntity> {
    return this.inTransaction(async (manager) => {
      const battles = manager.getRepository(BattleEntity);
      const battle = await this.findLockedBattle(battles, id);

      if (battle.creatorUserId !== artistId) {
        throw new ForbiddenException("Only the battle creator can cancel it");
      }
      if (battle.status !== BattleStatus.OPEN) {
        throw new ConflictException("Only an open battle can be cancelled");
      }

      battle.status = BattleStatus.CANCELLED;
      return battles.save(battle);
    });
  }

  async withdraw(id: string, artistId: string): Promise<BattleEntity> {
    return this.inTransaction(async (manager) => {
      const battles = manager.getRepository(BattleEntity);
      const participants = manager.getRepository(BattleParticipantEntity);
      const battle = await this.findLockedBattle(battles, id);

      if (battle.status !== BattleStatus.ACCEPTED) {
        throw new ConflictException("Only an accepted battle can be withdrawn from");
      }

      const activeSession = await manager
        .getRepository(LiveSessionEntity)
        .findOne({
          where: {
            battleId: id,
            status: In([
              LiveSessionStatus.STARTING,
              LiveSessionStatus.LIVE,
              LiveSessionStatus.ENDING,
            ]),
          },
        });
      if (activeSession) {
        throw new ConflictException("A battle cannot be withdrawn after it starts");
      }

      const participation = await participants.findOne({
        where: {
          battleId: id,
          userId: artistId,
          role: BattleParticipantRole.OPPONENT,
          status: BattleParticipantStatus.JOINED,
        },
      });
      if (!participation) {
        throw new ForbiddenException("Only the accepted opponent can withdraw");
      }

      participation.status = BattleParticipantStatus.WITHDRAWN;
      await participants.save(participation);
      battle.status = BattleStatus.OPEN;
      return battles.save(battle);
    });
  }

  private async findLockedBattle(
    repository: Repository<BattleEntity>,
    id: string,
  ): Promise<BattleEntity> {
    const battle = await repository.findOne({
      where: { id },
      lock: { mode: "pessimistic_write" },
    });

    if (!battle) {
      throw new NotFoundException("Battle not found");
    }
    return battle;
  }

  private async resolveDescription(
    manager: EntityManager,
    dto: CreateBattleDto,
  ): Promise<string | null> {
    const topicMode = dto.topicMode ?? BattleTopicMode.CUSTOM;

    if (topicMode === BattleTopicMode.RANDOM) {
      const [topic] = await manager.query<{ description: string }[]>(
        `SELECT "description"
           FROM "${LIVE_ARENA_SCHEMA}"."battles"
           WHERE "description" IS NOT NULL AND btrim("description") <> ''
           ORDER BY random()
           LIMIT 1`,
      );
      if (!topic) {
        throw new BadRequestException(
          "No saved battle topics are available for random selection",
        );
      }
      return topic.description;
    }

    if (topicMode === BattleTopicMode.EXISTING) {
      if (!dto.existingTopic?.trim()) {
        throw new BadRequestException(
          "Choose a saved battle description as the topic",
        );
      }
      const [topic] = await manager.query<{ description: string }[]>(
        `SELECT "description"
           FROM "${LIVE_ARENA_SCHEMA}"."battles"
           WHERE "description" = $1
           LIMIT 1`,
        [dto.existingTopic],
      );
      if (!topic) {
        throw new BadRequestException(
          "The selected topic is not in the saved battle descriptions",
        );
      }
      return topic.description;
    }

    return dto.description ?? null;
  }

  private async inTransaction<T>(
    work: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.dataSource.transaction(work);
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const code = (error.driverError as { code?: string }).code;
        if (code === "23505") {
          throw new ConflictException("Battle participation already exists");
        }
        if (code === "23503") {
          throw new NotFoundException("Artist account or battle no longer exists");
        }
      }
      throw error;
    }
  }
}
