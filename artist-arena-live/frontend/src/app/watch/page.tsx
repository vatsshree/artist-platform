"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { CompetitionStatusPanel } from "@/components/CompetitionStatusPanel";
import Voting from "@/components/Voting/Voting";
import {
  getBattle,
  getSpectatorLiveToken,
  listLiveBattles,
} from "@/services/api";
import type {
  BattleParticipant,
  LiveBattle,
  LiveKitTokenResponse,
} from "@/types/arena";

const LiveRoomPanel = dynamic(() => import("@/components/LiveRoomPanel"), {
  ssr: false,
  loading: () => (
    <p className="mt-6 text-sm text-stone-500">Preparing spectator room...</p>
  ),
});

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Could not load live battles.";
}

export default function WatchPage() {
  const { user, token, isLoading: isAuthLoading } = useAuth();
  const [battles, setBattles] = useState<LiveBattle[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyBattleId, setBusyBattleId] = useState<string | null>(null);
  const [selectedBattle, setSelectedBattle] = useState<LiveBattle | null>(null);
  const [roomCredentials, setRoomCredentials] =
    useState<LiveKitTokenResponse | null>(null);
  const [participants, setParticipants] = useState<BattleParticipant[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const activeBattles = await listLiveBattles();
      setBattles(activeBattles);
      setSelectedBattle((current) =>
        current
          ? activeBattles.find((battle) => battle.id === current.id) ?? null
          : null,
      );
    } catch (loadError: unknown) {
      setError(getErrorMessage(loadError));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function watchBattle(battle: LiveBattle) {
    if (!token) return;
    setBusyBattleId(battle.id);
    setSelectedBattle(battle);
    setRoomCredentials(null);
    setParticipants([]);
    setError(null);
    try {
      const [credentials, details] = await Promise.all([
        getSpectatorLiveToken(token, battle.id),
        getBattle(battle.id),
      ]);
      setRoomCredentials(credentials);
      setParticipants(details.participants);
    } catch (watchError: unknown) {
      setError(getErrorMessage(watchError));
      setSelectedBattle(null);
    } finally {
      setBusyBattleId(null);
    }
  }

  function leaveRoom() {
    setRoomCredentials(null);
    setSelectedBattle(null);
    setParticipants([]);
  }

  return (
    <main data-arena-page className="mx-auto min-h-[70vh] max-w-7xl px-4 py-8 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">
            From the front row
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Watch Live
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-stone-600">
            Watch active public battles using a viewer-only connection. Spectators
            cannot publish camera, microphone, or screen-share media.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          disabled={isLoading}
          className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-ember disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-5 rounded-sm border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </p>
      )}

      {selectedBattle && (
        <>
          <CompetitionStatusPanel
            battleId={selectedBattle.id}
            participants={participants}
            topicFallback={selectedBattle.description}
          />
          {roomCredentials && (
            <LiveRoomPanel
              battleId={selectedBattle.id}
              credentials={roomCredentials}
              mode="spectator"
              token={token}
              battleTitle={selectedBattle.title}
              participantNames={Object.fromEntries(
                participants.map((participant) => [
                  participant.userId,
                  participant.username,
                ]),
              )}
              onLeave={leaveRoom}
            />
          )}
          {token && user && roomCredentials && (
            <Voting
              battleId={selectedBattle.id}
              token={token}
              currentUserId={user.id}
              participants={participants}
            />
          )}
        </>
      )}

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Active public battles</h2>
        {isLoading ? (
          <p className="mt-4 rounded-sm border border-stone-200 bg-white p-5 text-sm text-stone-600">
            Loading active battles...
          </p>
        ) : battles.length ? (
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            {battles.map((battle) => {
              const isSelected = selectedBattle?.id === battle.id && roomCredentials;
              const phaseLabel = battle.competitionState.phase.replace(/_/g, " ");
              return (
                <article
                  key={battle.id}
                  className="flex flex-col justify-between gap-4 rounded-sm border border-stone-200 bg-white p-5 shadow-sm transition-colors hover:border-ember sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-sm bg-rose-50 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-rose-700">
                        Live
                      </span>
                      <span className="text-xs font-semibold text-stone-500">
                        {battle.category === "HAND_DRAWN" ? "Hand drawn" : "Digital art"}
                      </span>
                    </div>
                    <h3 className="mt-3 break-words text-lg font-semibold">{battle.title}</h3>
                    {battle.description && (
                      <p className="mt-2 line-clamp-2 text-sm leading-6 text-stone-600">
                        {battle.description}
                      </p>
                    )}
                    <p className="mt-3 text-sm text-stone-500">
                      {battle.durationMinutes} minutes ·{" "}
                      {battle.competitionFormat === "CAMERA"
                        ? "Camera format"
                        : "Screen-share format"}
                    </p>
                    <p className="mt-2 text-sm font-semibold capitalize text-stone-700">
                      {phaseLabel}
                    </p>
                    <p className="mt-1 text-xs text-stone-500">
                      Creator {battle.competitionState.readiness.creator ? "ready" : "waiting"} ·
                      {" "}Opponent {battle.competitionState.readiness.opponent ? "ready" : "waiting"}
                    </p>
                  </div>
                  {user && token ? (
                    <button
                      type="button"
                      onClick={() => void watchBattle(battle)}
                      disabled={busyBattleId !== null || Boolean(isSelected)}
                      className="shrink-0 rounded-full bg-ember px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busyBattleId === battle.id
                        ? "Joining..."
                        : isSelected
                          ? "Watching"
                          : "Watch stream"}
                    </button>
                  ) : (
                    <Link
                      href="/login"
                      className="shrink-0 rounded-full bg-ember px-5 py-3 text-center text-sm font-bold text-white transition-colors hover:bg-orange-600"
                    >
                      Sign in to watch
                    </Link>
                  )}
                </article>
              );
            })}
          </div>
        ) : !error ? (
          <div className="mt-4 rounded-sm border border-dashed border-stone-300 bg-white p-6">
            <h3 className="font-semibold">No live battles right now</h3>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              When a public battle starts streaming, it will appear here.
            </p>
          </div>
        ) : null}
      </section>
      {isAuthLoading && (
        <p className="mt-5 text-sm text-stone-500">Checking your sign-in...</p>
      )}
    </main>
  );
}
