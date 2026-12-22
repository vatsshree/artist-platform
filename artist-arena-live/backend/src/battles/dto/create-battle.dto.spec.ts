import { validateSync } from "class-validator";
import { CreateBattleDto } from "./create-battle.dto";
import {
  BATTLE_DURATION_OPTIONS,
  BattleCategory,
  CompetitionFormat,
} from "../enums/battle.enums";

describe("CreateBattleDto duration", () => {
  function createDto(durationMinutes: number): CreateBattleDto {
    return Object.assign(new CreateBattleDto(), {
      title: "Test battle",
      category: BattleCategory.HAND_DRAWN,
      durationMinutes,
      competitionFormat: CompetitionFormat.CAMERA,
    });
  }

  it.each(BATTLE_DURATION_OPTIONS)(
    "accepts the selectable %i-minute duration",
    (duration) => {
      expect(validateSync(createDto(duration))).toHaveLength(0);
    },
  );

  it.each([1, 7, 29, 35, 60])(
    "rejects the unsupported %i-minute creation duration",
    (duration) => {
      expect(
        validateSync(createDto(duration)).some((error) =>
          Object.prototype.hasOwnProperty.call(
            error.constraints ?? {},
            "isIn",
          ),
        ),
      ).toBe(true);
    },
  );
});
