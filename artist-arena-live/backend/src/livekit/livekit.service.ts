import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AccessToken,
  Room,
  RoomServiceClient,
  TrackSource,
  WebhookEvent,
  WebhookReceiver,
} from "livekit-server-sdk";

@Injectable()
export class LiveKitService {
  private readonly roomService: RoomServiceClient;
  private readonly webhookReceiver: WebhookReceiver;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly serverUrl: string;

  constructor(config: ConfigService) {
    this.serverUrl = config.getOrThrow<string>("LIVEKIT_URL");
    this.apiKey = config.getOrThrow<string>("LIVEKIT_API_KEY");
    this.apiSecret = config.getOrThrow<string>("LIVEKIT_API_SECRET");
    if (!this.serverUrl.trim() || !this.apiKey.trim() || !this.apiSecret.trim()) {
      throw new Error("LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET are required");
    }

    const managementUrl = new URL(this.serverUrl);
    if (managementUrl.protocol === "wss:") {
      managementUrl.protocol = "https:";
    } else if (managementUrl.protocol === "ws:") {
      managementUrl.protocol = "http:";
    } else if (
      managementUrl.protocol !== "https:" &&
      managementUrl.protocol !== "http:"
    ) {
      throw new Error("LIVEKIT_URL must use https, http, wss, or ws");
    }

    this.roomService = new RoomServiceClient(
      managementUrl.toString().replace(/\/$/, ""),
      this.apiKey,
      this.apiSecret,
    );
    this.webhookReceiver = new WebhookReceiver(this.apiKey, this.apiSecret);
  }

  getClientUrl(): string {
    return this.serverUrl;
  }

  async createRoom(roomName: string, battleId: string): Promise<void> {
    await this.roomService.createRoom({
      name: roomName,
      emptyTimeout: 900,
      departureTimeout: 60,
      maxParticipants: 100,
      metadata: JSON.stringify({ battleId }),
    });
  }

  async endRoom(roomName: string): Promise<void> {
    const rooms = await this.roomService.listRooms([roomName]);
    if (rooms.some((room) => room.name === roomName)) {
      await this.roomService.deleteRoom(roomName);
    }
  }

  async getRoom(roomName: string): Promise<Room | null> {
    const rooms = await this.roomService.listRooms([roomName]);
    return rooms.find((room) => room.name === roomName) ?? null;
  }

  async removeParticipant(roomName: string, identity: string): Promise<void> {
    const participants = await this.roomService.listParticipants(roomName);
    if (participants.some((participant) => participant.identity === identity)) {
      await this.roomService.removeParticipant(roomName, identity);
    }
  }

  async isSpectatorConnected(roomName: string, userId: string): Promise<boolean> {
    const participants = await this.roomService.listParticipants(roomName);
    const identityPrefix = `spectator-${userId}-`;
    return participants.some((participant) =>
      participant.identity.startsWith(identityPrefix),
    );
  }

  async getConnectedSpectatorIds(
    roomName: string,
    excludedUserIds: string[],
  ): Promise<string[]> {
    if (!(await this.getRoom(roomName))) return [];
    const participants = await this.roomService.listParticipants(roomName);
    const spectatorPattern =
      /^spectator-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return [
      ...new Set(
        participants
          .map((participant) => spectatorPattern.exec(participant.identity)?.[1])
          .filter(
            (userId): userId is string =>
              typeof userId === "string" &&
              !excludedUserIds.includes(userId),
          ),
      ),
    ];
  }

  async createArtistToken(
    roomName: string,
    userId: string,
    role: string,
    battleId: string,
  ): Promise<{ token: string; identity: string; expiresAt: string }> {
    const ttlSeconds = 60 * 60;
    const accessToken = new AccessToken(this.apiKey, this.apiSecret, {
      identity: userId,
      name: role,
      ttl: ttlSeconds,
      attributes: { role, battleId },
    });
    accessToken.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canPublishSources: [
        TrackSource.CAMERA,
        TrackSource.MICROPHONE,
        TrackSource.SCREEN_SHARE,
        TrackSource.SCREEN_SHARE_AUDIO,
      ],
      canSubscribe: true,
      canPublishData: false,
    });

    return {
      token: await accessToken.toJwt(),
      identity: userId,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    };
  }

  async createSpectatorToken(
    roomName: string,
    identity: string,
    battleId: string,
  ): Promise<{ token: string; identity: string; expiresAt: string }> {
    const ttlSeconds = 30 * 60;
    const accessToken = new AccessToken(this.apiKey, this.apiSecret, {
      identity,
      name: "Spectator",
      ttl: ttlSeconds,
      attributes: { role: "SPECTATOR", battleId },
    });
    accessToken.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: false,
      canSubscribe: true,
      canPublishData: false,
    });

    return {
      token: await accessToken.toJwt(),
      identity,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    };
  }

  verifyWebhook(body: string, authorization: string): Promise<WebhookEvent> {
    return this.webhookReceiver.receive(body, authorization);
  }
}
