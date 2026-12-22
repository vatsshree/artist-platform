"use client";

import { io } from "socket.io-client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCompetitionState,
  getLiveArenaSocketUrl,
  markBattleReady,
} from "@/services/api";
import type {
  BattleParticipant,
  BattleParticipantRole,
  CompetitionPhase,
  CompetitionState,
} from "@/types/arena";

interface CompetitionStatusPanelProps {
  battleId: string;
  participants: BattleParticipant[];
  currentUserId?: string;
  token?: string | null;
  topicFallback?: string | null;
  onStateChange?: (state: CompetitionState) => void;
}

type ReadyEvent = {
  battleId: string;
  readiness: CompetitionState["readiness"];
  phase: CompetitionPhase;
};

const phaseLabels: Record<CompetitionPhase, string> = {
  WAITING_FOR_LIVE_SESSION: "Waiting for live room",
  WAITING_FOR_READY: "Waiting for artists",
  COMPETITION: "Competition in progress",
  SUBMISSION: "Submission phase",
  READY_FOR_JUDGING: "Ready for judging",
  AUDIENCE_VOTING: "Audience voting",
  COMPLETED: "Results ready",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCompetitionPhase(value: unknown): value is CompetitionPhase {
  return (
    value === "WAITING_FOR_LIVE_SESSION" ||
    value === "WAITING_FOR_READY" ||
    value === "COMPETITION" ||
    value === "SUBMISSION" ||
    value === "READY_FOR_JUDGING" ||
    value === "AUDIENCE_VOTING" ||
    value === "COMPLETED"
  );
}

function isCompetitionState(value: unknown): value is CompetitionState {
  if (!isRecord(value) || !isRecord(value.readiness)) {
    return false;
  }
  const nullableString = (item: unknown) =>
    item === null || typeof item === "string";
  const nullableNumber = (item: unknown) =>
    item === null || typeof item === "number";
  const statuses = [
    "OPEN",
    "ACCEPTED",
    "READY",
    "LIVE",
    "SUBMISSION",
    "READY_FOR_JUDGING",
    "AUDIENCE_VOTING",
    "COMPLETED",
    "CANCELLED",
  ];
  return (
    typeof value.battleId === "string" &&
    typeof value.status === "string" &&
    statuses.includes(value.status) &&
    isCompetitionPhase(value.phase) &&
    typeof value.serverTime === "string" &&
    nullableString(value.topic) &&
    nullableNumber(value.durationMinutes) &&
    nullableNumber(value.submissionDurationMinutes) &&
    typeof value.readiness.creator === "boolean" &&
    typeof value.readiness.opponent === "boolean" &&
    nullableString(value.readiness.creatorReadyAt) &&
    nullableString(value.readiness.opponentReadyAt) &&
    nullableString(value.competitionStartedAt) &&
    nullableString(value.competitionEndsAt) &&
    nullableNumber(value.competitionRemainingSeconds) &&
    nullableString(value.submissionStartedAt) &&
    nullableString(value.submissionDeadlineAt) &&
    nullableNumber(value.submissionRemainingSeconds) &&
    nullableString(value.sessionId)
  );
}

function isReadyEvent(value: unknown): value is ReadyEvent {
  const readiness = isRecord(value) ? value.readiness : undefined;
  return (
    isRecord(value) &&
    typeof value.battleId === "string" &&
    isCompetitionPhase(value.phase) &&
    isRecord(readiness) &&
    typeof readiness.creator === "boolean" &&
    typeof readiness.opponent === "boolean" &&
    (readiness.creatorReadyAt === null ||
      typeof readiness.creatorReadyAt === "string") &&
    (readiness.opponentReadyAt === null ||
      typeof readiness.opponentReadyAt === "string")
  );
}

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function getParticipantName(
  participants: BattleParticipant[],
  role: BattleParticipantRole,
): string {
  const participant = participants.find(
    (item) => item.role === role && item.status === "JOINED",
  );
  return participant ? `@${participant.username}` : role === "CREATOR" ? "Creator" : "Opponent";
}

export function CompetitionStatusPanel({
  battleId,
  participants,
  currentUserId,
  token,
  topicFallback,
  onStateChange,
}: CompetitionStatusPanelProps) {
  const [competition, setCompetition] = useState<CompetitionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readyError, setReadyError] = useState<string | null>(null);
  const [isMarkingReady, setIsMarkingReady] = useState(false);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [clientNow, setClientNow] = useState(Date.now());
  const mounted = useRef(false);
  const activeBattleId = useRef(battleId);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  activeBattleId.current = battleId;

  const applyCompetition = useCallback((next: CompetitionState) => {
    setCompetition(next);
    setClockOffsetMs(Date.parse(next.serverTime) - Date.now());
    setError(null);
    setLoading(false);
    onStateChange?.(next);
  }, [onStateChange]);

  const refresh = useCallback(async () => {
    try {
      const next = await getCompetitionState(battleId);
      if (mounted.current && activeBattleId.current === battleId) {
        applyCompetition(next);
      }
    } catch (loadError: unknown) {
      if (mounted.current && activeBattleId.current === battleId) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load the competition status.",
        );
        setLoading(false);
      }
    }
  }, [applyCompetition, battleId]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) {
      clearTimeout(refreshTimer.current);
    }
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      void refresh();
    }, 40);
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    setCompetition(null);
    setError(null);
    setReadyError(null);
    setLoading(true);
    setIsRealtimeConnected(false);
    void refresh();

    const socket = io(getLiveArenaSocketUrl(), { autoConnect: false });
    const onConnect = () => {
      setIsRealtimeConnected(true);
      void refresh();
    };
    const onDisconnect = () => setIsRealtimeConnected(false);
    const onReadyChanged = (payload: unknown) => {
      if (!isReadyEvent(payload) || payload.battleId !== battleId) {
        return;
      }
      setCompetition((current) =>
        current
          ? {
              ...current,
              readiness: payload.readiness,
              phase: payload.phase,
            }
          : current,
      );
      scheduleRefresh();
    };
    const onStateSnapshot = (payload: unknown) => {
      if (isCompetitionState(payload) && payload.battleId === battleId) {
        applyCompetition(payload);
      }
    };
    const onBattleEvent = (payload: unknown) => {
      if (isRecord(payload) && payload.battleId === battleId) {
        scheduleRefresh();
      }
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("artist.ready_changed", onReadyChanged);
    socket.on("battle.started", onBattleEvent);
    socket.on("competition.timer.updated", onStateSnapshot);
    socket.on("competition.time.expired", onBattleEvent);
    socket.on("submission.started", onBattleEvent);
    socket.on("submission.timer.updated", onStateSnapshot);
    socket.on("submission.deadline.expired", onBattleEvent);
    socket.on("audience.voting.started", onBattleEvent);
    socket.on("audience.voting.closed", onBattleEvent);
    socket.on("battle.phase.changed", onBattleEvent);
    socket.on("battle.status.changed", onBattleEvent);
    socket.connect();

    const clockTimer = setInterval(() => setClientNow(Date.now()), 1000);
    return () => {
      mounted.current = false;
      if (refreshTimer.current) {
        clearTimeout(refreshTimer.current);
        refreshTimer.current = null;
      }
      clearInterval(clockTimer);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("artist.ready_changed", onReadyChanged);
      socket.off("battle.started", onBattleEvent);
      socket.off("competition.timer.updated", onStateSnapshot);
      socket.off("competition.time.expired", onBattleEvent);
      socket.off("submission.started", onBattleEvent);
      socket.off("submission.timer.updated", onStateSnapshot);
      socket.off("submission.deadline.expired", onBattleEvent);
      socket.off("audience.voting.started", onBattleEvent);
      socket.off("audience.voting.closed", onBattleEvent);
      socket.off("battle.phase.changed", onBattleEvent);
      socket.off("battle.status.changed", onBattleEvent);
      socket.disconnect();
    };
  }, [applyCompetition, battleId, refresh, scheduleRefresh]);

  const ownRole = participants.find(
    (participant) =>
      participant.userId === currentUserId && participant.status === "JOINED",
  )?.role;
  const ownReady =
    ownRole === "CREATOR"
      ? competition?.readiness.creator
      : ownRole === "OPPONENT"
        ? competition?.readiness.opponent
        : false;
  const canMarkReady = Boolean(
    token &&
      ownRole &&
      competition?.phase === "WAITING_FOR_READY" &&
      competition.status !== "COMPLETED" &&
      competition.status !== "CANCELLED" &&
      !ownReady &&
      !isMarkingReady,
  );

  async function handleReady() {
    if (!token || !ownRole || !canMarkReady) {
      return;
    }
    setIsMarkingReady(true);
    setReadyError(null);
    try {
      const state = await markBattleReady(token, battleId);
      if (mounted.current && activeBattleId.current === battleId) {
        applyCompetition(state);
      }
    } catch (readyRequestError: unknown) {
      setReadyError(
        readyRequestError instanceof Error
          ? readyRequestError.message
          : "Could not mark you ready.",
      );
      await refresh();
    } finally {
      setIsMarkingReady(false);
    }
  }

  const activeDeadline =
    competition?.phase === "COMPETITION"
      ? competition.competitionEndsAt
      : competition?.phase === "SUBMISSION"
        ? competition.submissionDeadlineAt
        : null;
  const deadlineMs = activeDeadline ? Date.parse(activeDeadline) : Number.NaN;
  const remainingSeconds = Number.isFinite(deadlineMs)
    ? Math.max(
        0,
        Math.ceil((deadlineMs - (clientNow + clockOffsetMs)) / 1000),
      )
    : null;
  const isBattleFinished =
      competition?.status === "COMPLETED" || competition?.status === "CANCELLED";
  const phaseHeading =
      competition?.status === "COMPLETED"
        ? "Battle ended"
        : competition?.status === "CANCELLED"
          ? "Battle cancelled"
          : competition
            ? phaseLabels[competition.phase]
            : "Competition status";

  return (
    <section className="mt-6 rounded-sm border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ember">
            Competition
          </p>
          <h2 className="mt-1 text-lg font-semibold">{phaseHeading}</h2>
        </div>
        <p className="text-xs font-medium text-stone-500" role="status">
          {isRealtimeConnected
            ? "Live updates connected"
            : "Reconnecting to live updates…"}
        </p>
      </div>

      {loading && !competition ? (
        <p className="mt-4 text-sm text-stone-600">Loading competition status…</p>
      ) : error && !competition ? (
        <div className="mt-4">
          <p role="alert" className="text-sm text-rose-800">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-3 rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold hover:border-ember"
          >
            Try again
          </button>
        </div>
      ) : competition ? (
        <>
          {isBattleFinished && (
            <p className="mt-4 rounded-sm border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
              This battle has ended.
            </p>
          )}
          <p className="mt-4 text-sm font-semibold text-ink">Topic</p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-stone-600">
            {competition.topic ?? topicFallback ?? "No topic was selected for this battle."}
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {(["CREATOR", "OPPONENT"] as const).map((role) => {
              const isReady =
                role === "CREATOR"
                  ? competition.readiness.creator
                  : competition.readiness.opponent;
              return (
                <div
                  key={role}
                  className="flex items-center justify-between gap-3 rounded-sm border border-stone-200 bg-stone-50 px-4 py-3"
                >
                  <span className="min-w-0 truncate text-sm font-semibold">
                    {getParticipantName(participants, role)}
                  </span>
                  <span
                    className={`shrink-0 text-xs font-bold ${
                      isReady ? "text-emerald-700" : "text-stone-500"
                    }`}
                  >
                    {isReady ? "Ready" : "Not ready"}
                  </span>
                </div>
              );
            })}
          </div>

          {!isBattleFinished && competition.phase === "WAITING_FOR_LIVE_SESSION" && (
            <p className="mt-4 text-sm text-stone-600">
              The live room has not started yet.
            </p>
          )}
          {!isBattleFinished && competition.phase === "WAITING_FOR_READY" && (
            <div className="mt-4">
              <p className="text-sm text-stone-600">
                The competition begins when both artists are ready.
              </p>
              {canMarkReady ? (
                <button
                  type="button"
                  onClick={() => void handleReady()}
                  disabled={isMarkingReady}
                  className="mt-4 rounded-full bg-ember px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isMarkingReady ? "Saving…" : "I’m ready"}
                </button>
              ) : ownReady ? (
                <p className="mt-3 text-sm font-semibold text-emerald-700" role="status">
                  You’re ready. Waiting for the other artist.
                </p>
              ) : null}
            </div>
          )}
          {!isBattleFinished && competition.phase === "COMPETITION" && (
            <div className="mt-5 rounded-sm border border-ember/30 bg-orange-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-ember">
                Competition time remaining
              </p>
              <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-ink" role="timer">
                {formatCountdown(
                  remainingSeconds ?? competition.competitionRemainingSeconds ?? 0,
                )}
              </p>
            </div>
          )}
          {!isBattleFinished && competition.phase === "SUBMISSION" && (
            <div className="mt-5 rounded-sm border border-amber-300 bg-amber-50 p-4">
              <p className="text-sm font-bold text-amber-900">
                Competition time has ended — Submission Phase
              </p>
              <p className="mt-2 text-xs font-bold uppercase tracking-wide text-amber-800">
                Submission time remaining
              </p>
              <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-ink" role="timer">
                {formatCountdown(
                  remainingSeconds ?? competition.submissionRemainingSeconds ?? 0,
                )}
              </p>
              <p className="mt-2 text-sm text-amber-900">
                Submit your final PNG artwork using the submission section below.
              </p>
            </div>
          )}
          {!isBattleFinished && competition.phase === "READY_FOR_JUDGING" && (
            <p className="mt-5 rounded-sm border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">
              Submission time has expired. This battle is ready for judging.
            </p>
          )}
          {!isBattleFinished && competition.phase === "AUDIENCE_VOTING" && (
            <p className="mt-5 rounded-sm border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-900">
              Audience voting is in progress. Both independent results will be revealed when voting and AI judging are complete.
            </p>
          )}
          {readyError && (
            <p role="alert" className="mt-4 text-sm text-rose-800">
              {readyError}
            </p>
          )}
          {error && (
            <p role="status" className="mt-4 text-xs text-amber-800">
              Could not refresh the latest server state: {error}
            </p>
          )}
        </>
      ) : null}
    </section>
  );
}
