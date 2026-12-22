import { ConfigService } from "@nestjs/config";
import { TokenVerifier } from "livekit-server-sdk";
import { LiveKitService } from "./livekit.service";

const apiKey = "test-livekit-key";
const apiSecret = "test-livekit-secret";
const roomName = "artist-arena-test-room";
const battleId = "86a59fc7-3df0-44d0-bf6d-02f479bcfa00";
const artistId = "7e8f6101-a998-4b54-a162-f0dca62403e0";
const spectatorId = "82db4ec2-d87d-4c5a-9ab2-3df0ad1a580b";
const secondSpectatorId = "96418ee2-180a-4a56-9cf9-27c32b9dc508";

function createService(): LiveKitService {
  const values: Record<string, string> = {
    LIVEKIT_URL: "wss://livekit.example.test",
    LIVEKIT_API_KEY: apiKey,
    LIVEKIT_API_SECRET: apiSecret,
  };
  const config = {
    getOrThrow: jest.fn((key: string) => values[key]),
  };
  return new LiveKitService(config as unknown as ConfigService);
}

describe("LiveKitService", () => {
  it("issues artist tokens with camera, microphone, and screen-sharing permissions", async () => {
    const service = createService();
    const credentials = await service.createArtistToken(
      roomName,
      artistId,
      "CREATOR",
      battleId,
    );
    const claims = await new TokenVerifier(apiKey, apiSecret).verify(
      credentials.token,
    );

    expect(credentials.identity).toBe(artistId);
    expect(claims.video).toMatchObject({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canPublishSources: [
        "camera",
        "microphone",
        "screen_share",
        "screen_share_audio",
      ],
    });
    expect(claims.video?.roomAdmin).not.toBe(true);
  });

  it("issues spectator tokens that can subscribe but cannot publish or control the room", async () => {
    const service = createService();
    const identity = "spectator-test-identity";
    const credentials = await service.createSpectatorToken(
      roomName,
      identity,
      battleId,
    );
    const claims = await new TokenVerifier(apiKey, apiSecret).verify(
      credentials.token,
    );

    expect(credentials.identity).toBe(identity);
    expect(claims.video).toMatchObject({
      room: roomName,
      roomJoin: true,
      canPublish: false,
      canSubscribe: true,
      canPublishData: false,
    });
    expect(claims.video?.roomAdmin).not.toBe(true);
    expect(claims.video?.roomRecord).not.toBe(true);
  });

  it("counts unique connected spectators while excluding the artists", async () => {
    const service = createService();
    const firstIdentity = `spectator-${spectatorId}-c04f0390-0ca5-4db4-b11e-dd2cbf3433da`;
    const secondIdentity = `spectator-${spectatorId}-86a59fc7-3df0-44d0-bf6d-02f479bcfa00`;
    const otherIdentity = `spectator-${secondSpectatorId}-82db4ec2-d87d-4c5a-9ab2-3df0ad1a580b`;
    const roomService = {
      listRooms: jest.fn().mockResolvedValue([{ name: roomName }]),
      listParticipants: jest.fn().mockResolvedValue([
        { identity: firstIdentity },
        { identity: secondIdentity },
        { identity: otherIdentity },
        { identity: artistId },
      ]),
    };
    (service as unknown as { roomService: typeof roomService }).roomService =
      roomService;

    await expect(
      service.getConnectedSpectatorIds(roomName, [artistId]),
    ).resolves.toEqual([spectatorId, secondSpectatorId]);
  });
});
