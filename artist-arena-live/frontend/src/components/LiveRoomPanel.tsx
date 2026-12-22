"use client";

import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useTracks,
} from "@livekit/components-react";
import { ConnectionState, Track } from "livekit-client";
import { io } from "socket.io-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { getLiveArenaSocketUrl, sendSpectatorReaction } from "@/services/api";
import type {
  BattleReactionEvent,
  LiveKitTokenResponse,
  SpectatorReaction,
} from "@/types/arena";

interface LiveRoomPanelProps {
  battleId: string;
  credentials: LiveKitTokenResponse;
  mode: "artist" | "spectator";
  token?: string | null;
  battleTitle: string;
  participantNames?: Record<string, string>;
  onLeave: () => void;
}

function isBattleReactionEvent(value: unknown): value is BattleReactionEvent {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const event = value as Record<string, unknown>;
  return (
    typeof event.battleId === "string" &&
    typeof event.sessionId === "string" &&
    (event.reaction === "HEART" || event.reaction === "THUMBS_UP") &&
    typeof event.reactionId === "string" &&
    typeof event.sentAt === "string"
  );
}

function reactionEmoji(reaction: SpectatorReaction): string {
  return reaction === "HEART" ? "❤️" : "👍";
}

function mediaErrorMessage(error: unknown, device: "camera" | "microphone" | "screen"): string {
  const mediaError = error instanceof Error ? error : undefined;
  if (
    mediaError?.name === "NotAllowedError" ||
    mediaError?.name === "PermissionDeniedError"
  ) {
    return `Allow ${device} access in your browser settings, then try again.`;
  }
  if (mediaError?.name === "NotFoundError" || mediaError?.name === "DevicesNotFoundError") {
    return `No ${device} device was found. Connect a device and try again.`;
  }
  return mediaError?.message || `Could not enable ${device}.`;
}

function connectionLabel(state: ConnectionState): string {
  switch (state) {
    case ConnectionState.Connected:
      return "Connected";
    case ConnectionState.Reconnecting:
      return "Reconnecting";
    case ConnectionState.Connecting:
      return "Connecting";
    default:
      return "Disconnected";
  }
}

function LiveRoomContent({
  battleId,
  mode,
  token,
  participantNames = {},
  onLeave,
}: Pick<
  LiveRoomPanelProps,
  | "battleId"
  | "mode"
  | "token"
  | "participantNames"
  | "onLeave"
>) {
  const connectionState = useConnectionState();
  const {
    localParticipant,
    isCameraEnabled,
    isMicrophoneEnabled,
    isScreenShareEnabled,
  } = useLocalParticipant();
  const tracks = useTracks([Track.Source.Camera, Track.Source.ScreenShare]);
  const participants = useParticipants();
  const initializedMedia = useRef(false);
  const reactionTimeouts = useRef<ReturnType<typeof setTimeout>[]>([]);
  const reactionCooldown = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenReactionIds = useRef(new Set<string>());
  const [isChangingMedia, setIsChangingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [reactionEvents, setReactionEvents] = useState<BattleReactionEvent[]>([]);
  const [reactionError, setReactionError] = useState<string | null>(null);
  const [isSendingReaction, setIsSendingReaction] = useState(false);
  const [canSendReaction, setCanSendReaction] = useState(true);

  const addReaction = useCallback((event: BattleReactionEvent) => {
    if (seenReactionIds.current.has(event.reactionId)) {
      return;
    }
    seenReactionIds.current.add(event.reactionId);
    setReactionEvents((current) =>
      [...current.slice(-4), event],
    );
    const timeout = setTimeout(() => {
      setReactionEvents((current) =>
        current.filter((item) => item.reactionId !== event.reactionId),
      );
      seenReactionIds.current.delete(event.reactionId);
      reactionTimeouts.current = reactionTimeouts.current.filter(
        (existingTimeout) => existingTimeout !== timeout,
      );
    }, 4000);
    reactionTimeouts.current.push(timeout);
  }, []);

  useEffect(() => {
    const socket = io(getLiveArenaSocketUrl(), { autoConnect: false });
    const onReaction = (payload: unknown) => {
      if (!isBattleReactionEvent(payload) || payload.battleId !== battleId) {
        return;
      }

      addReaction(payload);
    };

    socket.on("battle.reaction", onReaction);
    socket.connect();
    return () => {
      socket.off("battle.reaction", onReaction);
      socket.disconnect();
      reactionTimeouts.current.forEach((timeout) => clearTimeout(timeout));
      reactionTimeouts.current = [];
      if (reactionCooldown.current) {
        clearTimeout(reactionCooldown.current);
        reactionCooldown.current = null;
      }
    };
  }, [addReaction, battleId]);

  useEffect(() => {
    if (
      mode !== "artist" ||
      connectionState !== ConnectionState.Connected ||
      initializedMedia.current
    ) {
      return;
    }

    initializedMedia.current = true;
    void Promise.all([
      localParticipant.setCameraEnabled(true).catch((error: unknown) => {
        setMediaError(mediaErrorMessage(error, "camera"));
      }),
      localParticipant.setMicrophoneEnabled(true).catch((error: unknown) => {
        setMediaError(mediaErrorMessage(error, "microphone"));
      }),
    ]);
  }, [connectionState, localParticipant, mode]);

  async function toggleCamera() {
    setIsChangingMedia(true);
    setMediaError(null);
    try {
      await localParticipant.setCameraEnabled(!isCameraEnabled);
    } catch (error: unknown) {
      setMediaError(mediaErrorMessage(error, "camera"));
    } finally {
      setIsChangingMedia(false);
    }
  }

  async function toggleMicrophone() {
    setIsChangingMedia(true);
    setMediaError(null);
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch (error: unknown) {
      setMediaError(mediaErrorMessage(error, "microphone"));
    } finally {
      setIsChangingMedia(false);
    }
  }

  async function toggleScreenShare() {
    setIsChangingMedia(true);
    setMediaError(null);
    try {
      await localParticipant.setScreenShareEnabled(!isScreenShareEnabled);
    } catch (error: unknown) {
      setMediaError(mediaErrorMessage(error, "screen"));
    } finally {
      setIsChangingMedia(false);
    }
  }

  async function sendReaction(reaction: SpectatorReaction) {
    if (
      mode !== "spectator" ||
      !token ||
      !connected ||
      !canSendReaction ||
      isSendingReaction
    ) {
      return;
    }

    setCanSendReaction(false);
    setIsSendingReaction(true);
    setReactionError(null);
    reactionCooldown.current = setTimeout(() => {
      setCanSendReaction(true);
      reactionCooldown.current = null;
    }, 1000);
    try {
      addReaction(await sendSpectatorReaction(token, battleId, reaction));
    } catch (error: unknown) {
      setReactionError(
        error instanceof Error ? error.message : "Could not send your reaction.",
      );
    } finally {
      setIsSendingReaction(false);
    }
  }

  const connected = connectionState === ConnectionState.Connected;
  const spectatorCount = participants.filter((participant) =>
    participant.identity.startsWith("spectator-"),
  ).length;

  return (
    <section className="mt-6 rounded-sm border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ember">
            {mode === "artist" ? "Artist room" : "Spectator room"}
          </p>
          <h2 className="mt-1 text-lg font-semibold">Live stream</h2>
        </div>
        <p
          role="status"
          className={`text-sm font-semibold ${
            connected ? "text-emerald-700" : "text-stone-600"
          }`}
        >
          {connectionLabel(connectionState)}
        </p>
      </div>

      {mediaError && (
        <p
          role="alert"
          className="mt-4 rounded-sm border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {mediaError}
        </p>
      )}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {tracks.map((trackRef) => {
          const isLocal = trackRef.participant.isLocal;
          const isScreen = trackRef.source === Track.Source.ScreenShare;
          return (
            <article
              key={`${trackRef.participant.identity}-${trackRef.source}`}
              className="overflow-hidden rounded-sm border border-stone-200 bg-stone-950"
            >
              <div className="aspect-video">
                <VideoTrack
                  trackRef={trackRef}
                  className="h-full w-full object-contain"
                />
              </div>
              <p className="px-3 py-2 text-xs font-medium text-white">
                {isLocal
                  ? "You"
                  : participantNames[trackRef.participant.identity]
                    ? `@${participantNames[trackRef.participant.identity]}`
                    : ["CREATOR", "OPPONENT"].includes(trackRef.participant.name || "")
                      ? "Other artist"
                      : trackRef.participant.name || "Other artist"}
                {isScreen ? " · Screen share" : " · Camera"}
              </p>
            </article>
          );
        })}
        {tracks.length === 0 && (
          <div className="flex aspect-video items-center justify-center rounded-sm border border-dashed border-stone-300 bg-stone-50 p-5 text-center text-sm text-stone-600 sm:col-span-2">
            {connected
              ? "Waiting for camera or screen video to be published."
              : "Connecting to the live room..."}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-stone-200 bg-stone-50 px-4 py-3">
        <p
          className="text-sm font-semibold text-ink"
          role="status"
          aria-live="polite"
        >
          {spectatorCount} {spectatorCount === 1 ? "spectator" : "spectators"} watching
        </p>
        {mode === "spectator" && token && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void sendReaction("HEART")}
              disabled={!connected || !canSendReaction || isSendingReaction}
              aria-label="Send a heart reaction"
              className="rounded-full border border-stone-300 bg-white px-4 py-2 text-lg transition-colors hover:border-ember hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              ❤️
            </button>
            <button
              type="button"
              onClick={() => void sendReaction("THUMBS_UP")}
              disabled={!connected || !canSendReaction || isSendingReaction}
              aria-label="Send a thumbs up reaction"
              className="rounded-full border border-stone-300 bg-white px-4 py-2 text-lg transition-colors hover:border-ember hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              👍
            </button>
          </div>
        )}
      </div>
      {mode === "spectator" && !token && (
        <p className="mt-2 text-xs text-stone-500">Sign in as a spectator to react.</p>
      )}
      {reactionError && (
        <p role="alert" className="mt-2 text-sm text-rose-800">
          {reactionError}
        </p>
      )}
      {reactionEvents.length > 0 && (
        <div
          className="mt-3 flex min-h-9 flex-wrap items-center gap-2"
          aria-live="polite"
          aria-label="Recent spectator reactions"
        >
          {reactionEvents.map((event) => (
            <span
              key={event.reactionId}
              className="rounded-full border border-stone-200 bg-white px-3 py-1 text-lg shadow-sm"
              title="Spectator reaction"
            >
              {reactionEmoji(event.reaction)}
            </span>
          ))}
        </div>
      )}

      <RoomAudioRenderer />

      <div className="mt-5 flex flex-wrap gap-2">
        {mode === "artist" && (
          <>
            <button
              type="button"
              onClick={() => void toggleCamera()}
              disabled={!connected || isChangingMedia}
              aria-pressed={isCameraEnabled}
              className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-ember disabled:cursor-not-allowed disabled:opacity-50"
            >
              Camera {isCameraEnabled ? "on" : "off"}
            </button>
            <button
              type="button"
              onClick={() => void toggleMicrophone()}
              disabled={!connected || isChangingMedia}
              aria-pressed={isMicrophoneEnabled}
              className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-ember disabled:cursor-not-allowed disabled:opacity-50"
            >
              Microphone {isMicrophoneEnabled ? "on" : "off"}
            </button>
            <button
              type="button"
              onClick={() => void toggleScreenShare()}
              disabled={!connected || isChangingMedia}
              aria-pressed={isScreenShareEnabled}
              className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-ember disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isScreenShareEnabled ? "Stop screen share" : "Share screen"}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onLeave}
          className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-ink/80"
        >
          Leave room
        </button>
      </div>
      {mode === "spectator" && (
        <p className="mt-3 text-xs text-stone-500">
          You are connected as a viewer. Publishing media is disabled.
        </p>
      )}
    </section>
  );
}

export default function LiveRoomPanel(props: LiveRoomPanelProps) {
  const [connectionError, setConnectionError] = useState<string | null>(null);

  return (
    <div>
      {connectionError && (
        <p
          role="alert"
          className="mt-6 rounded-sm border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          Could not connect to LiveKit: {connectionError}
        </p>
      )}
      <LiveKitRoom
        key={`${props.credentials.sessionId}-${props.credentials.identity}`}
        serverUrl={props.credentials.serverUrl}
        token={props.credentials.token}
        connect
        audio={false}
        video={false}
        options={{ adaptiveStream: true, dynacast: true }}
        onError={(error) => setConnectionError(error.message)}
        onMediaDeviceFailure={(_failure, kind) => {
          setConnectionError(
            `Could not access your ${
              kind === "audioinput"
                ? "microphone"
                : kind === "videoinput"
                  ? "camera"
                  : "media device"
            }. Check browser permissions and try again.`,
          );
        }}
        onDisconnected={() => {
          setConnectionError((current) => current ?? "The room connection ended.");
        }}
      >
        <LiveRoomContent {...props} />
      </LiveKitRoom>
      <p className="mt-3 text-sm text-stone-500">
        {props.battleTitle} · {props.mode === "artist" ? props.credentials.role : "Spectator"}
      </p>
    </div>
  );
}
