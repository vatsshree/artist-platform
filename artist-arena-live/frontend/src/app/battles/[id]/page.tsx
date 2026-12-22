"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { CompetitionStatusPanel } from "@/components/CompetitionStatusPanel";
import { ArtworkSubmissionPanel } from "@/components/ArtworkSubmissionPanel";
import { BattleResultsPanel } from "@/components/BattleResultsPanel";
import {
  getArtistLiveToken,
  getBattle,
  startLiveBattle,
} from "@/services/api";
import type {
  BattleDetails,
  CompetitionState,
  LiveKitTokenResponse,
} from "@/types/arena";

const LiveRoomPanel = dynamic(() => import("@/components/LiveRoomPanel"), {
  ssr: false,
  loading: () => (
    <p className="mt-6 text-sm text-stone-500">Preparing live room...</p>
  ),
});

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Could not load this battle.";
}

export default function BattleDetailsPage() {
  const params = useParams<{ id: string }>();
  const { user, token } = useAuth();
  const [battle, setBattle] = useState<BattleDetails | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [roomCredentials, setRoomCredentials] =
    useState<LiveKitTokenResponse | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const creatorUsername = battle
    ? battle.participants.find(
        (participant) => participant.userId === battle.creatorUserId,
      )?.username
    : undefined;

  const loadBattle = useCallback(async () => {
    const item = await getBattle(params.id);
    setBattle(item);
    return item;
  }, [params.id]);

  const handleCompetitionState = useCallback((state: CompetitionState) => {
    setBattle((current) => {
      if (
        !current ||
        (current.status === state.status && current.description === state.topic)
      ) {
        return current;
      }
      return { ...current, status: state.status, description: state.topic };
    });
  }, []);

  useEffect(() => {
    let active = true;
    loadBattle()
      .then((item) => {
        if (active) setBattle(item);
      })
      .catch((loadError: unknown) => {
        if (active) setError(getErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadBattle]);

  const isParticipant = Boolean(
    user &&
      battle?.participants.some(
        (participant) =>
          participant.userId === user.id && participant.status === "JOINED",
      ),
  );
  const isLiveStage = Boolean(
    battle &&
      ["LIVE", "SUBMISSION", "READY_FOR_JUDGING", "AUDIENCE_VOTING"].includes(battle.status),
  );
  const canJoinLive =
    isParticipant && (battle?.status === "ACCEPTED" || isLiveStage);

  async function joinLiveBattle() {
    if (!token || !battle || !canJoinLive) return;
    setIsJoining(true);
    setLiveError(null);
    try {
      if (battle.status === "ACCEPTED") {
        await startLiveBattle(token, battle.id);
      }
      const credentials = await getArtistLiveToken(token, battle.id);
      setRoomCredentials(credentials);
      await loadBattle();
    } catch (joinError: unknown) {
      setLiveError(getErrorMessage(joinError));
      try {
        await loadBattle();
      } catch {
        setError("Could not refresh the battle state after the live-room request.");
      }
    } finally {
      setIsJoining(false);
    }
  }

  return (
    <main data-arena-page className="mx-auto min-h-[70vh] max-w-5xl px-4 py-8 md:px-6">
      <Link href="/battles" className="text-sm font-bold text-ember underline">
        Back to battles
      </Link>
      {isLoading ? (
        <p className="mt-8 text-sm text-black/55">Loading battle...</p>
      ) : error ? (
        <p role="alert" className="mt-5 rounded-sm border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      ) : battle ? (
        <>
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-ember">
            {battle.status.replace(/_/g, " ")}
          </p>
          <h1 className="mt-2 break-words text-2xl font-bold tracking-tight sm:text-3xl">
            {battle.title}
          </h1>
          {battle.description && (
            <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-stone-600">
              <span className="font-semibold text-ink">Battle topic: </span>
              {battle.description}
            </p>
          )}
          <dl className="mt-6 grid gap-4 rounded-sm border border-stone-200 bg-white p-5 shadow-sm transition-colors hover:border-ember sm:grid-cols-2">
            <div>
              <dt className="text-xs font-bold uppercase tracking-wide text-black/45">Category</dt>
              <dd className="mt-1 font-semibold">
                {battle.category === "HAND_DRAWN" ? "Hand drawn" : "Digital art"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-wide text-black/45">Duration</dt>
              <dd className="mt-1 font-semibold">{battle.durationMinutes} minutes</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-wide text-black/45">Format</dt>
              <dd className="mt-1 font-semibold">
                {battle.competitionFormat === "CAMERA" ? "Camera" : "Screen sharing"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-wide text-black/45">Created by</dt>
              <dd className="mt-1 font-semibold">
                {user?.id === battle.creatorUserId
                  ? "You"
                  : creatorUsername
                    ? `@${creatorUsername}`
                    : "Artist"}
              </dd>
            </div>
            {battle.entryRequirements && (
              <div className="sm:col-span-2">
                <dt className="text-xs font-bold uppercase tracking-wide text-black/45">
                  Entry requirements
                </dt>
                <dd className="mt-1 whitespace-pre-wrap font-semibold">
                  {battle.entryRequirements}
                </dd>
              </div>
            )}
          </dl>

            {isLiveStage && (
              <CompetitionStatusPanel
                battleId={battle.id}
                participants={battle.participants}
                currentUserId={user?.id}
                token={token}
                topicFallback={battle.description}
                onStateChange={handleCompetitionState}
              />
            )}
            {isParticipant &&
              user &&
              token &&
              (battle.status === "SUBMISSION" ||
                battle.status === "READY_FOR_JUDGING" ||
                battle.status === "AUDIENCE_VOTING") && (
                <ArtworkSubmissionPanel
                  battleId={battle.id}
                  battleStatus={battle.status}
                  participants={battle.participants}
                  currentUserId={user.id}
                  token={token}
                />
              )}
            {canJoinLive && !roomCredentials && (
              <section className="mt-7 rounded-sm border border-stone-200 bg-white p-5">
                <h2 className="font-semibold">
                  {battle.status === "LIVE" ? "Battle is live" : "Ready to go live?"}
                </h2>
                <p className="mt-2 text-sm leading-6 text-stone-600">
                  Join with your camera and microphone, or share your screen once connected.
                  Your browser will ask for media permissions when you join.
                </p>
                <button
                  type="button"
                  onClick={() => void joinLiveBattle()}
                  disabled={isJoining}
                  className="mt-4 rounded-full bg-ember px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isJoining
                    ? "Connecting..."
                    : battle.status === "LIVE"
                      ? "Join live battle"
                      : "Start & join live battle"}
                </button>
              </section>
            )}
            {battle.status === "ACCEPTED" && !isParticipant && (
              <p className="mt-6 rounded-sm border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">
                Only the two joined artists can start or join this live battle.
              </p>
            )}
            {battle.status === "ACCEPTED" && !user && (
              <p className="mt-6 rounded-sm border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">
                <Link href="/login" className="font-semibold text-ember underline">
                  Sign in
                </Link>{" "}
                to join the live battle.
              </p>
            )}
            {liveError && (
              <p
                role="alert"
                className="mt-5 rounded-sm border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {liveError}
              </p>
            )}
            {roomCredentials && (
              <LiveRoomPanel
                battleId={battle.id}
                credentials={roomCredentials}
                mode="artist"
                token={token}
                battleTitle={battle.title}
                participantNames={Object.fromEntries(
                  battle.participants.map((participant) => [
                    participant.userId,
                    participant.username,
                  ]),
                )}
                onLeave={() => setRoomCredentials(null)}
              />
            )}

          <section className="mt-8">
            <h2 className="text-lg font-semibold">Participants</h2>
            {battle.participants.length ? (
              <ul className="mt-4 space-y-3">
                {battle.participants.map((participant) => (
                  <li
                    key={participant.id}
                    className="flex flex-wrap justify-between gap-2 rounded-sm border border-stone-200 bg-white px-4 py-3 transition-colors hover:border-ember hover:bg-orange-50/50"
                  >
                    <span className="font-semibold">
                      @{participant.username}
                    </span>
                    <span className="text-sm text-black/55">
                      {participant.role.toLowerCase()} · {participant.status.toLowerCase()}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 rounded-sm border border-dashed border-stone-300 bg-white px-4 py-3 text-sm text-stone-600">
                The backend has not recorded participants for this battle.
              </p>
            )}
          </section>
          {token &&
            (battle.status === "COMPLETED" ||
              (isParticipant &&
                (battle.status === "READY_FOR_JUDGING" ||
                  battle.status === "AUDIENCE_VOTING"))) && (
              <BattleResultsPanel
                battleId={battle.id}
                token={token}
                participants={battle.participants}
              />
            )}
        </>
      ) : null}
    </main>
  );
}
