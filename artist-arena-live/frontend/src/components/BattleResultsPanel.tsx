"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import {
  getAudienceVotingStatus,
  getAiJudgingStatus,
  getParticipantArtworkUrl,
  retryAiJudging,
} from "@/services/api";
import { getAiJudgeLabel } from "@/lib/ai-judge-label";
import type {
  AiJudgingStatus,
  AudienceVotingState,
  BattleParticipant,
} from "@/types/arena";

interface BattleResultsPanelProps {
  battleId: string;
  token: string;
  participants: BattleParticipant[];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Could not load battle results.";
}

export function BattleResultsPanel({
  battleId,
  token,
  participants,
}: BattleResultsPanelProps) {
  const [judging, setJudging] = useState<AiJudgingStatus | null>(null);
  const [voting, setVoting] = useState<AudienceVotingState | null>(null);
  const [artworkUrls, setArtworkUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  const loadStatus = useCallback(
    () =>
      Promise.all([
        getAiJudgingStatus(token, battleId),
        getAudienceVotingStatus(token, battleId),
      ]),
    [battleId, token],
  );

  useEffect(() => {
    let active = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const [status, votingStatus] = await loadStatus();
        if (!active) return;
        setJudging(status);
        setVoting(votingStatus);
        setError(null);
        if (
          status.status === "PROCESSING" ||
          status.status === "NOT_STARTED" ||
          votingStatus.status === "PENDING" ||
          votingStatus.status === "OPEN" ||
          ((votingStatus.status === "CLOSED" ||
            votingStatus.status === "NOT_HELD") &&
            status.status !== "FAILED")
        ) {
          timeout = setTimeout(() => void poll(), 2500);
        }
      } catch (loadError: unknown) {
        if (active) setError(errorMessage(loadError));
      }
    };

    void poll();
    return () => {
      active = false;
      if (timeout) clearTimeout(timeout);
    };
  }, [loadStatus]);

  const evaluation = judging?.evaluationResult;
  const resultsReady = Boolean(voting?.results && evaluation);
  const failedWithVotingResults = Boolean(
    judging?.status === "FAILED" && voting?.results,
  );

  useEffect(() => {
    const artistIds =
      judging?.status === "SUCCEEDED" && resultsReady && evaluation?.artists?.length
        ? evaluation.artists.map((artist) => artist.artist_id)
        : failedWithVotingResults && participants.length >= 2
          ? participants.slice(0, 2).map((participant) => participant.userId)
          : [];

    if (!artistIds.length) {
      setArtworkUrls({});
      return;
    }

    let active = true;
    Promise.all(
      artistIds.map(async (artistId) => {
        const artwork = await getParticipantArtworkUrl(
          token,
          battleId,
          artistId,
        );
        return [artistId, artwork.url] as const;
      }),
    )
      .then((entries) => {
        if (active) setArtworkUrls(Object.fromEntries(entries));
      })
      .catch((artworkError: unknown) => {
        if (active) setError(errorMessage(artworkError));
      });

    return () => {
      active = false;
    };
  }, [
    battleId,
    evaluation?.artists,
    failedWithVotingResults,
    judging?.status,
    participants,
    resultsReady,
    token,
  ]);

  async function retry() {
    setIsRetrying(true);
    setError(null);
    try {
      await retryAiJudging(token, battleId);
      const [nextJudging, nextVoting] = await Promise.all([
        getAiJudgingStatus(token, battleId),
        getAudienceVotingStatus(token, battleId),
      ]);
      setJudging(nextJudging);
      setVoting(nextVoting);
    } catch (retryError: unknown) {
      setError(errorMessage(retryError));
    } finally {
      setIsRetrying(false);
    }
  }

  const canRetry = judging?.status === "FAILED";

  return (
    <section className="mt-8 rounded-sm border border-stone-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">Battle results</h2>
      {judging?.status === "PROCESSING" || judging?.status === "NOT_STARTED" ? (
        <p className="mt-3 text-sm text-stone-600" role="status">
          AI judging is processing...
        </p>
      ) : null}
      {judging?.status === "SUCCEEDED" && !resultsReady && (
        <p className="mt-3 text-sm text-stone-600" role="status">
          AI judging is complete. Waiting for audience voting to close before revealing both outcomes.
        </p>
      )}
      {judging?.status === "FAILED" && (
        <p className="mt-3 text-sm text-rose-800" role="alert">
          {judging.failureReason ?? "AI judging failed."}
        </p>
      )}
      {error && (
        <p className="mt-3 text-sm text-rose-800" role="alert">
          {error}
        </p>
      )}

      {resultsReady && judging?.status === "SUCCEEDED" && evaluation && voting?.results && (
        <>
          <p className="mt-3 text-sm text-stone-700">
            Topic: <span className="font-semibold text-ink">{evaluation.topic}</span>
          </p>

          {/* A. Submitted Artwork */}
          <div className="mt-5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-ink">
              Submitted Artwork
            </h3>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              {evaluation.artists.map((artist) => {
                const participant = participants.find(
                  (item) => item.userId === artist.artist_id,
                );
                const name = participant?.username ?? "Artist";
                const artworkUrl = artworkUrls[artist.artist_id];
                return (
                  <article
                    key={artist.artist_id}
                    className="overflow-hidden rounded-sm border border-stone-200 bg-white"
                  >
                    {artworkUrl ? (
                      <Image
                        src={artworkUrl}
                        alt={`Submitted artwork by @${name}`}
                        width={900}
                        height={700}
                        unoptimized
                        className="h-72 w-full bg-stone-50 object-contain sm:h-80"
                      />
                    ) : (
                      <div className="flex h-72 items-center justify-center bg-stone-50 px-4 text-sm text-stone-500 sm:h-80">
                        Permanent artwork is not available yet.
                      </div>
                    )}
                    <div className="border-t border-stone-100 px-4 py-3">
                      <p className="font-semibold text-ink">@{name}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* B. Model Scores */}
          <div className="mt-6 rounded-sm border border-stone-200 bg-stone-50 p-4">
            <h3 className="text-base font-bold text-ink">Model Scores</h3>
            <p className="mt-1 text-xs text-stone-700">
              {getAiJudgeLabel(evaluation)}
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-xs uppercase tracking-wide text-stone-700">
                    <th className="py-2 pr-4 font-semibold">Artist</th>
                    <th className="py-2 pr-4 font-semibold">Aesthetic</th>
                    <th className="py-2 pr-4 font-semibold">Topic relevance</th>
                    <th className="py-2 font-semibold">Combined score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {evaluation.artists.map((artist) => {
                    const participant = participants.find(
                      (item) => item.userId === artist.artist_id,
                    );
                    const name = participant?.username ?? "Artist";
                    return (
                      <tr key={artist.artist_id}>
                        <td className="py-2.5 pr-4 font-semibold text-ink">@{name}</td>
                        <td className="py-2.5 pr-4 font-medium">
                          {artist.aesthetic.score_0_to_100.toFixed(2)}
                        </td>
                        <td className="py-2.5 pr-4 font-medium">
                          {artist.topic_relevance.score_0_to_100.toFixed(2)}
                        </td>
                        <td className="py-2.5 text-base font-bold text-ember">
                          {artist.combined_score_0_to_100.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-stone-700">
              Scores are normalized model outputs, not percentages of artistic quality.
            </p>
          </div>

          {/* C. Audience Votes */}
          <div className="mt-4 rounded-sm border border-stone-200 bg-stone-50 p-4">
            <h3 className="text-base font-bold text-ink">Audience Votes</h3>
            <p className="mt-2 text-sm font-semibold">
              {voting.results.outcome === "ARTIST_A_WINS"
                ? `Artist A (@${participants.find((item) => item.userId === voting.results?.artistAId)?.username ?? "Artist"}) has more audience votes`
                : voting.results.outcome === "ARTIST_B_WINS"
                  ? `Artist B (@${participants.find((item) => item.userId === voting.results?.artistBId)?.username ?? "Artist"}) has more audience votes`
                  : voting.results.outcome === "TIE"
                    ? "Audience vote is tied"
                    : voting.results.outcome === "NOT_HELD"
                      ? "Voting was not held because no spectators were connected"
                      : "Insufficient votes to determine an audience winner"}
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-sm border border-stone-200 bg-white px-3.5 py-2.5 text-sm">
                <p className="font-semibold text-ink">
                  @{participants.find((item) => item.userId === voting.results?.artistAId)?.username ?? "Artist A"}
                </p>
                <p className="mt-1 text-sm font-semibold text-ember">
                  {voting.results.artistAVotes} votes ({voting.results.artistAPercentage.toFixed(2)}%)
                </p>
              </div>
              <div className="rounded-sm border border-stone-200 bg-white px-3.5 py-2.5 text-sm">
                <p className="font-semibold text-ink">
                  @{participants.find((item) => item.userId === voting.results?.artistBId)?.username ?? "Artist B"}
                </p>
                <p className="mt-1 text-sm font-semibold text-ember">
                  {voting.results.artistBVotes} votes ({voting.results.artistBPercentage.toFixed(2)}%)
                </p>
              </div>
            </div>
            <p className="mt-3 text-xs text-stone-700">
              Total valid votes: <span className="font-semibold text-ink">{voting.results.totalValidVotes}</span>
            </p>
          </div>

          <p className="mt-4 text-xs text-stone-700">
            Evaluated {new Date(evaluation.evaluated_at).toLocaleString()}
          </p>
        </>
      )}

      {failedWithVotingResults && voting?.results && (
        <>
          <div className="mt-5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-ink">
              Submitted Artwork
            </h3>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              {participants.slice(0, 2).map((participant) => {
                const name = participant.username ?? "Artist";
                const artworkUrl = artworkUrls[participant.userId];
                return (
                  <article
                    key={participant.userId}
                    className="overflow-hidden rounded-sm border border-stone-200 bg-white"
                  >
                    {artworkUrl ? (
                      <Image
                        src={artworkUrl}
                        alt={`Submitted artwork by @${name}`}
                        width={900}
                        height={700}
                        unoptimized
                        className="h-72 w-full bg-stone-50 object-contain sm:h-80"
                      />
                    ) : (
                      <div className="flex h-72 items-center justify-center bg-stone-50 px-4 text-sm text-stone-500 sm:h-80">
                        Permanent artwork is not available yet.
                      </div>
                    )}
                    <div className="border-t border-stone-100 px-4 py-3">
                      <p className="font-semibold text-ink">@{name}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          <div className="mt-4 rounded-sm border border-stone-200 bg-stone-50 p-4">
            <h3 className="text-base font-bold text-ink">Audience Votes</h3>
            <p className="mt-2 text-sm font-semibold">
              {voting.results.outcome === "ARTIST_A_WINS"
                ? `Artist A (@${participants.find((item) => item.userId === voting.results?.artistAId)?.username ?? "Artist"}) has more audience votes`
                : voting.results.outcome === "ARTIST_B_WINS"
                  ? `Artist B (@${participants.find((item) => item.userId === voting.results?.artistBId)?.username ?? "Artist"}) has more audience votes`
                  : voting.results.outcome === "TIE"
                    ? "Audience vote is tied"
                    : voting.results.outcome === "NOT_HELD"
                      ? "Voting was not held because no spectators were connected"
                      : "Insufficient votes to determine an audience winner"}
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-sm border border-stone-200 bg-white px-3.5 py-2.5 text-sm">
                <p className="font-semibold text-ink">
                  @{participants.find((item) => item.userId === voting.results?.artistAId)?.username ?? "Artist A"}
                </p>
                <p className="mt-1 text-sm font-semibold text-ember">
                  {voting.results.artistAVotes} votes ({voting.results.artistAPercentage.toFixed(2)}%)
                </p>
              </div>
              <div className="rounded-sm border border-stone-200 bg-white px-3.5 py-2.5 text-sm">
                <p className="font-semibold text-ink">
                  @{participants.find((item) => item.userId === voting.results?.artistBId)?.username ?? "Artist B"}
                </p>
                <p className="mt-1 text-sm font-semibold text-ember">
                  {voting.results.artistBVotes} votes ({voting.results.artistBPercentage.toFixed(2)}%)
                </p>
              </div>
            </div>
            <p className="mt-3 text-xs text-stone-700">
              Total valid votes: <span className="font-semibold text-ink">{voting.results.totalValidVotes}</span>
            </p>
          </div>
        </>
      )}

      {canRetry && (
        <button
          type="button"
          onClick={() => void retry()}
          disabled={isRetrying}
          className="mt-4 rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-ember disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isRetrying ? "Retrying..." : "Retry AI judging"}
        </button>
      )}
    </section>
  );
}
