import { ConfigService } from "@nestjs/config";
import { AuthenticatedArtist } from "../auth/types/authenticated-artist";
import { BattleStatus } from "../battles/enums/battle.enums";
import { AiJudgingService } from "./ai-judging.service";
import { ArtworkSubmissionsController } from "./artwork-submissions.controller";
import { ArtworkSubmissionsService } from "./artwork-submissions.service";
import { AudienceVotingService } from "../voting/audience-voting.service";

const battleId = "86a59fc7-3df0-44d0-bf6d-02f479bcfa00";
const artist: AuthenticatedArtist = {
  id: "7e8f6101-a998-4b54-a162-f0dca62403e0",
};

describe("ArtworkSubmissionsController", () => {
  it("starts judging after the second final submission makes the battle ready", async () => {
    const submissions = {
      submit: jest.fn().mockResolvedValue({
        battleId,
        artistId: artist.id,
        readyForJudging: true,
        status: BattleStatus.READY_FOR_JUDGING,
      }),
    };
    const aiJudging = {
      requestEvaluation: jest.fn().mockResolvedValue({
        battleId,
        status: "PROCESSING",
      }),
    };
    const audienceVoting = {
      processBattle: jest.fn().mockResolvedValue(undefined),
    };
    const controller = new ArtworkSubmissionsController(
      submissions as unknown as ArtworkSubmissionsService,
      {} as ConfigService,
      aiJudging as unknown as AiJudgingService,
      audienceVoting as unknown as AudienceVotingService,
    );

    await controller.submit(battleId, artist, undefined);

    expect(aiJudging.requestEvaluation).toHaveBeenCalledWith(battleId);
    expect(audienceVoting.processBattle).toHaveBeenCalledWith(battleId);
  });

  it("does not start judging after only one final submission", async () => {
    const submissions = {
      submit: jest.fn().mockResolvedValue({
        battleId,
        artistId: artist.id,
        readyForJudging: false,
        status: BattleStatus.SUBMISSION,
      }),
    };
    const aiJudging = {
      requestEvaluation: jest.fn(),
    };
    const audienceVoting = {
      processBattle: jest.fn(),
    };
    const controller = new ArtworkSubmissionsController(
      submissions as unknown as ArtworkSubmissionsService,
      {} as ConfigService,
      aiJudging as unknown as AiJudgingService,
      audienceVoting as unknown as AudienceVotingService,
    );

    await controller.submit(battleId, artist, undefined);

    expect(aiJudging.requestEvaluation).not.toHaveBeenCalled();
    expect(audienceVoting.processBattle).not.toHaveBeenCalled();
  });
});
