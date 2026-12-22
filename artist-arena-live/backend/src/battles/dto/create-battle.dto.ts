import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from "class-validator";
import {
  BattleCategory,
  BATTLE_DURATION_OPTIONS,
  BattleTopicMode,
  CompetitionFormat,
} from "../enums/battle.enums";

export class CreateBattleDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsEnum(BattleTopicMode)
  topicMode?: BattleTopicMode;

  @ValidateIf((battle: CreateBattleDto) => battle.topicMode === BattleTopicMode.EXISTING)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  existingTopic?: string;

  @IsEnum(BattleCategory)
  category!: BattleCategory;

  @IsIn(BATTLE_DURATION_OPTIONS)
  durationMinutes!: number;

  @IsEnum(CompetitionFormat)
  competitionFormat!: CompetitionFormat;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  entryRequirements?: string;
}
