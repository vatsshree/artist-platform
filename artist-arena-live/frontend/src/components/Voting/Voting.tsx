"use client";

import Image from "next/image";
import { io } from "socket.io-client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  castAudienceVote,
  getAiJudgingStatus,
  getAudienceVotingStatus,
  getLiveArenaSocketUrl,
  getParticipantArtworkUrl,
} from "@/services/api";
import type {
  AiJudgingStatus,
  AudienceOutcome,
  AudienceVotingState,
  BattleParticipant,
} from "@/types/arena";

interface VotingProps {
  battleId: string;
  token: string;
  currentUserId: string;
  participants: BattleParticipant[];
}

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function outcomeLabel(outcome: AudienceOutcome): string {
  switch (outcome) {
    case "ARTIST_A_WINS":
      return "Artist A has more audience votes";
    case "ARTIST_B_WINS":
      return "Artist B has more audience votes";
    case "TIE":
      return "Audience vote is tied";
    case "INSUFFICIENT_VOTES":
      return "Insufficient votes to determine an audience winner";
    case "NOT_HELD":
      return "Voting was not held because no spectators were connected";
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Could not load audience voting.";
}

export default function Voting({
  battleId,
  token,
  currentUserId,
  participants,
}: VotingProps) {
  const [voting, setVoting] = useState<AudienceVotingState | null>(null);
  const [judging, setJudging] = useState<AiJudgingStatus | null>(null);
  const [artworkUrls, setArtworkUrls] = useState<Record<string, string>>({});
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [clientNow, setClientNow] = useState(Date.now());

  const artistA = useMemo(
    () => participants.find((participant) => participant.role === "CREATOR"),
    [participants],
  );
  const artistB = useMemo(
    () => participants.find((participant) => participant.role === "OPPONENT"),
    [participants],
  );
  const isArtist = participants.some(
    (participant) => participant.userId === currentUserId,
  );

  const refresh = useCallback(async () => {
    try {
      const state = await getAudienceVotingStatus(token, battleId);
      setVoting(state);
      setClockOffsetMs(Date.parse(state.serverTime) - Date.now());
      setError(null);
    } catch (loadError: unknown) {
      setError(errorMessage(loadError));
    }
  }, [battleId, token]);

  const resultsReady = Boolean(voting?.results && judging?.evaluationResult);
  const hasFinalVotingResults = Boolean(voting?.results);

  useEffect(() => {
    void refresh();
    const socket = io(getLiveArenaSocketUrl(), { autoConnect: false });
    const refreshBattle = (payload: unknown) => {
      if (
        typeof payload === "object" &&
        payload !== null &&
        "battleId" in payload &&
        payload.battleId === battleId
      ) {
        void refresh();
      }
    };
    socket.on("connect", refresh);
    socket.on("audience.voting.started", refreshBattle);
    socket.on("audience.vote.received", refreshBattle);
    socket.on("audience.voting.closed", refreshBattle);
    socket.on("audience.voting.skipped", refreshBattle);
    socket.on("battle.status.changed", refreshBattle);
    socket.connect();
    const poll = setInterval(() => void refresh(), 5000);
    const clock = setInterval(() => setClientNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
      socket.off("connect", refresh);
      socket.off("audience.voting.started", refreshBattle);
      socket.off("audience.vote.received", refreshBattle);
      socket.off("audience.voting.closed", refreshBattle);
      socket.off("audience.voting.skipped", refreshBattle);
      socket.off("battle.status.changed", refreshBattle);
      socket.disconnect();
    };
  }, [battleId, refresh]);

  useEffect(() => {
    if (
      voting?.status !== "OPEN" ||
      !artistA?.userId ||
      !artistB?.userId
    ) {
      setArtworkUrls({});
      return;
    }
    let active = true;
    const refreshArtwork = () => {
      Promise.all(
        [artistA.userId, artistB.userId].map(async (artistId) => {
          const result = await getParticipantArtworkUrl(
            token,
            battleId,
            artistId,
          );
          return [artistId, result.url] as const;
        }),
      )
        .then((entries) => {
          if (active) setArtworkUrls(Object.fromEntries(entries));
        })
        .catch((artworkError: unknown) => {
          if (active) setError(errorMessage(artworkError));
        });
    };
    refreshArtwork();
    const refreshTimer = setInterval(refreshArtwork, 4 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(refreshTimer);
    };
  }, [
    artistA?.userId,
    artistB?.userId,
    battleId,
    token,
    voting?.status,
  ]);

  useEffect(() => {
    if (!hasFinalVotingResults) {
      setJudging(null);
      return;
    }
    let active = true;
    getAiJudgingStatus(token, battleId)
      .then((result) => {
        if (active) setJudging(result);
      })
      .catch((loadError: unknown) => {
        if (active) setError(errorMessage(loadError));
      });
    return () => {
      active = false;
    };
  }, [battleId, hasFinalVotingResults, token]);

  async function submitVote() {
    if (
      isArtist ||
      voting?.status !== "OPEN" ||
      voting.alreadyVoted ||
      !selectedArtistId ||
      isSubmitting
    ) {
      return;
    }
    setIsSubmitting(true);
    setError(null);
    setConfirmation(null);
    try {
      await castAudienceVote(token, battleId, selectedArtistId);
      setConfirmation("Your vote has been recorded. You cannot change it.");
      setSelectedArtistId(null);
      await refresh();
    } catch (voteError: unknown) {
      setError(errorMessage(voteError));
      await refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  const deadlineMs = voting?.deadlineAt
    ? Date.parse(voting.deadlineAt)
    : Number.NaN;
  const remainingSeconds = Number.isFinite(deadlineMs)
    ? Math.max(0, Math.ceil((deadlineMs - (clientNow + clockOffsetMs)) / 1000))
    : voting?.remainingSeconds ?? null;

  return (
    <section className="mt-6 rounded-sm border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ember">
        Audience
      </p>
      <h2 className="mt-1 text-lg font-semibold">Audience voting</h2>

      {voting?.status === "NOT_STARTED" || voting?.status === "PENDING" ? (
        <p className="mt-4 text-sm text-stone-600" role="status">
          Voting will start after both artists submit, if spectators are connected.
        </p>
      ) : null}

      {voting?.status === "OPEN" && (
        <>
          <div className="mt-4 rounded-sm border border-amber-300 bg-amber-50 p-4">
            <p className="text-sm font-bold text-amber-900">Voting time remaining</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink" role="timer">
              {formatCountdown(remainingSeconds ?? 0)}
            </p>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {[artistA, artistB].map((artist, index) => {
              if (!artist) return null;
              const label = index === 0 ? "Artist A" : "Artist B";
              const artworkUrl = artworkUrls[artist.userId];
              return (
                <article
                  key={artist.userId}
                  className="overflow-hidden rounded-sm border border-stone-200"
                >
                  {artworkUrl ? (
                    <Image
                      src={artworkUrl}
                      alt={`Final artwork by @${artist.username}`}
                      width={900}
                      height={700}
                      unoptimized
                      className="max-h-96 w-full bg-stone-50 object-contain"
                    />
                  ) : (
                    <div className="flex min-h-40 items-center justify-center bg-stone-50 px-4 text-sm text-stone-500">
                      Loading submitted artwork…
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 p-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                        {label}
                      </p>
                      <h3 className="font-semibold">@{artist.username}</h3>
                    </div>
                    {!isArtist && !voting.alreadyVoted && (
                      <button
                        type="button"
                        aria-pressed={selectedArtistId === artist.userId}
                        onClick={() => setSelectedArtistId(artist.userId)}
                        className={`rounded-full border px-4 py-2 text-sm font-semibold ${
                          selectedArtistId === artist.userId
                            ? "border-ember bg-orange-50 text-ember"
                            : "border-stone-300 text-ink hover:border-ember"
                        }`}
                      >
                        Vote for {label}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {isArtist ? (
            <p className="mt-4 text-sm text-stone-600">
              Artists cannot vote in their own battle.
            </p>
          ) : voting.alreadyVoted ? (
            <p className="mt-4 text-sm font-semibold text-emerald-800" role="status">
              Your vote has been recorded. You cannot change it.
            </p>
          ) : (
            <button
              type="button"
              onClick={() => void submitVote()}
              disabled={!selectedArtistId || isSubmitting}
              className="mt-4 rounded-full bg-ember px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? "Submitting vote…" : "Submit vote"}
            </button>
          )}
        </>
      )}

      {voting?.status === "CLOSED" && !resultsReady && (
        <p className="mt-4 text-sm text-stone-600" role="status">
          Voting is closed. Waiting for AI judging; both independent outcomes will be revealed together.
        </p>
      )}
      {voting?.status === "NOT_HELD" && !resultsReady && (
        <p className="mt-4 text-sm text-stone-600" role="status">
          No spectators were connected, so voting was skipped. Waiting for AI judging before results are revealed.
        </p>
      )}
      {resultsReady && voting?.results && judging?.evaluationResult && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <article className="rounded-sm border border-stone-200 bg-stone-50 p-4">
            <h3 className="font-semibold">Audience outcome</h3>
            <p className="mt-2 text-sm font-semibold">
              {voting.results.outcome
                ? outcomeLabel(voting.results.outcome)
                : "No audience outcome"}
            </p>
            <p className="mt-2 text-sm text-stone-600">
              {voting.results.totalValidVotes} valid votes
            </p>
            <p className="mt-1 text-sm text-stone-600">
              @{artistA?.username ?? "Artist A"}: {voting.results.artistAVotes} (
              {voting.results.artistAPercentage.toFixed(2)}%) · @
              {artistB?.username ?? "Artist B"}: {voting.results.artistBVotes} (
              {voting.results.artistBPercentage.toFixed(2)}%)
            </p>
          </article>
          <article className="rounded-sm border border-stone-200 bg-stone-50 p-4">
            <h3 className="font-semibold">AI outcome</h3>
            <p className="mt-2 text-sm text-stone-600">
              AI scores are independent of audience votes; no overall winner formula is applied.
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {judging.evaluationResult.artists.map((result) => {
                const participant = participants.find(
                  (item) => item.userId === result.artist_id,
                );
                return (
                  <li key={result.artist_id} className="flex justify-between gap-3">
                    <span>@{participant?.username ?? "Artist"}</span>
                    <span className="font-semibold">
                      {result.combined_score_0_to_100.toFixed(2)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </article>
        </div>
      )}

      {confirmation && (
        <p className="mt-4 text-sm font-semibold text-emerald-800" role="status">
          {confirmation}
        </p>
      )}
      {error && (
        <p className="mt-4 text-sm text-rose-800" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
