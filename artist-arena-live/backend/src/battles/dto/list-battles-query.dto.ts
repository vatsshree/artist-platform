import { Type } from "class-transformer";
import { IsEnum, IsIn, IsInt, IsOptional, Max, Min } from "class-validator";
import {
  BattleCategory,
  BattleStatus,
} from "../enums/battle.enums";

export class ListBattlesQueryDto {
  @IsOptional()
  @IsEnum(BattleStatus)
  status?: BattleStatus;

  @IsOptional()
  @IsEnum(BattleCategory)
  category?: BattleCategory;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class MyBattlesQueryDto extends ListBattlesQueryDto {
  @IsOptional()
  @IsIn(["all", "created", "joined"])
  view?: "all" | "created" | "joined";
}
