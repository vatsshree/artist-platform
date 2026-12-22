"use client";

import { io } from "socket.io-client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getArtworkSubmissionStatus,
  getLiveArenaSocketUrl,
  submitBattleArtwork,
} from "@/services/api";
import type {
  ArtworkSubmissionStatus,
  BattleParticipant,
} from "@/types/arena";

const maximumArtworkBytes = 10 * 1024 * 1024;

interface ArtworkSubmissionPanelProps {
  battleId: string;
  battleStatus: string;
  participants: BattleParticipant[];
  currentUserId: string;
  token: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

export function ArtworkSubmissionPanel({
  battleId,
  battleStatus,
  participants,
  currentUserId,
  token,
}: ArtworkSubmissionPanelProps) {
  const [status, setStatus] = useState<ArtworkSubmissionStatus | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [clientNow, setClientNow] = useState(Date.now());

  const ownParticipation = participants.find(
    (participant) =>
      participant.userId === currentUserId && participant.status === "JOINED",
  );
  const participantNames = useMemo(
    () => new Map(participants.map((participant) => [participant.userId, participant.username])),
    [participants],
  );

  const refresh = useCallback(async () => {
    try {
      const next = await getArtworkSubmissionStatus(token, battleId);
      setStatus(next);
      setClockOffsetMs(Date.parse(next.serverTime) - Date.now());
      setError(null);
    } catch (loadError: unknown) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load artwork submission status.",
      );
    } finally {
      setLoading(false);
    }
  }, [battleId, token]);

  useEffect(() => {
    setLoading(true);
    setStatus(null);
    setConfirmation(null);
    void refresh();

    const socket = io(getLiveArenaSocketUrl(), { autoConnect: false });
    const onConnect = () => void refresh();
    const refreshForBattle = (payload: unknown) => {
      if (isRecord(payload) && payload.battleId === battleId) {
        void refresh();
      }
    };
    socket.on("connect", onConnect);
    socket.on("submission.received", refreshForBattle);
    socket.on("submission.deadline.expired", refreshForBattle);
    socket.on("battle.phase.changed", refreshForBattle);
    socket.on("battle.status.changed", refreshForBattle);
    socket.connect();

    const clock = setInterval(() => setClientNow(Date.now()), 1000);
    return () => {
      clearInterval(clock);
      socket.off("connect", onConnect);
      socket.off("submission.received", refreshForBattle);
      socket.off("submission.deadline.expired", refreshForBattle);
      socket.off("battle.phase.changed", refreshForBattle);
      socket.off("battle.status.changed", refreshForBattle);
      socket.disconnect();
    };
  }, [battleId, refresh]);

  async function submitArtwork() {
    if (!file || !ownParticipation || isUploading || status?.status !== "SUBMISSION") {
      return;
    }
    setIsUploading(true);
    setError(null);
    setConfirmation(null);
    try {
      const result = await submitBattleArtwork(token, battleId, file);
      setConfirmation(
        result.readyForJudging
          ? "Your artwork is submitted. Both artists have submitted; the battle is ready for AI judging."
          : "Your final artwork has been submitted. The opponent’s submission is still pending.",
      );
      setFile(null);
      await refresh();
    } catch (submitError: unknown) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not submit artwork.",
      );
      await refresh();
    } finally {
      setIsUploading(false);
    }
  }

  const deadlineMs = status?.deadlineAt ? Date.parse(status.deadlineAt) : Number.NaN;
  const remainingSeconds = Number.isFinite(deadlineMs)
    ? Math.max(0, Math.ceil((deadlineMs - (clientNow + clockOffsetMs)) / 1000))
    : status?.remainingSeconds ?? null;
  const ownSubmission = status?.submissions.find(
    (submission) => submission.artistId === currentUserId,
  );
  const isSubmissionOpen = status?.status === "SUBMISSION";
  const isReadyForJudging =
    status?.status === "READY_FOR_JUDGING" || battleStatus === "READY_FOR_JUDGING";

  return (
    <section className="mt-6 rounded-sm border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ember">
          Final artwork
        </p>
        <h2 className="mt-1 text-lg font-semibold">Artwork submission</h2>
      </div>

      {loading && !status ? (
        <p className="mt-4 text-sm text-stone-600">Loading submission status…</p>
      ) : (
        <>
          {isSubmissionOpen && (
            <div className="mt-4 rounded-sm border border-amber-300 bg-amber-50 p-4">
              <p className="text-sm font-bold text-amber-900">
                Submission time remaining
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink" role="timer">
                {formatCountdown(remainingSeconds ?? 0)}
              </p>
            </div>
          )}

          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {status?.submissions.map((submission) => (
              <li
                key={submission.artistId}
                className="flex items-center justify-between gap-3 rounded-sm border border-stone-200 bg-stone-50 px-4 py-3"
              >
                <span className="truncate text-sm font-semibold">
                  {submission.artistId === currentUserId
                    ? "You"
                    : `@${participantNames.get(submission.artistId) ?? "Artist"}`}
                </span>
                <span
                  className={`shrink-0 text-xs font-bold ${
                    submission.submitted ? "text-emerald-700" : "text-stone-500"
                  }`}
                >
                  {submission.submitted ? "Submitted" : "Not submitted"}
                </span>
              </li>
            ))}
          </ul>

          {isSubmissionOpen && !ownSubmission?.submitted && (
            <div className="mt-5">
              <label
                htmlFor={`artwork-${battleId}`}
                className="block text-sm font-semibold text-ink"
              >
                Choose your final PNG artwork
              </label>
              <input
                id={`artwork-${battleId}`}
                type="file"
                accept="image/png,.png"
                onChange={(event) => {
                  setError(null);
                  setFile(event.currentTarget.files?.[0] ?? null);
                }}
                disabled={isUploading}
                className="mt-2 block w-full text-sm text-stone-700 file:mr-4 file:rounded-full file:border-0 file:bg-orange-50 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-ember hover:file:bg-orange-100"
              />
              {file && (
                <p className="mt-2 text-xs text-stone-500">
                  {file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB
                </p>
              )}
              {file && file.size > maximumArtworkBytes && (
                <p className="mt-2 text-sm text-rose-800">
                  Artwork must be 10 MB or smaller.
                </p>
              )}
              <button
                type="button"
                onClick={() => void submitArtwork()}
                disabled={!file || file.size > maximumArtworkBytes || isUploading}
                className="mt-4 rounded-full bg-ember px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isUploading ? "Uploading artwork…" : "Submit final artwork"}
              </button>
            </div>
          )}

          {ownSubmission?.submitted && isSubmissionOpen && (
            <p className="mt-4 text-sm font-semibold text-emerald-800" role="status">
              Your final artwork is submitted. You cannot replace it.
            </p>
          )}
          {isReadyForJudging &&
            status?.submissions.length === 2 &&
            status.submissions.every((submission) => submission.submitted) && (
            <p className="mt-5 rounded-sm border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">
              The submission phase has closed. This battle is ready for AI judging; no winner is determined here.
            </p>
          )}
          {isReadyForJudging &&
            !(
              status?.submissions.length === 2 &&
              status.submissions.every((submission) => submission.submitted)
            ) && (
              <p className="mt-5 rounded-sm border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                The submission deadline has passed with one or more final artworks missing. The battle is in the existing ready-for-judging state; no winner is determined here.
              </p>
            )}
          {!isSubmissionOpen && !isReadyForJudging && (
            <p className="mt-4 text-sm text-stone-600">
              Artwork submission opens when the competition timer ends.
            </p>
          )}
        </>
      )}

      {confirmation && (
        <p className="mt-4 text-sm font-semibold text-emerald-800" role="status">
          {confirmation}
        </p>
      )}
      {error && (
        <div className="mt-4">
          <p role="alert" className="text-sm text-rose-800">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-2 text-sm font-semibold text-ember underline"
          >
            Refresh status
          </button>
        </div>
      )}
    </section>
  );
}
