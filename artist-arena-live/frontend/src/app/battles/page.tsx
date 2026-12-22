"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BattleCard } from "@/components/BattleCard";
import { CreateBattleForm } from "@/components/CreateBattleForm";
import { useAuth } from "@/context/AuthContext";
import {
  acceptBattle,
  cancelBattle,
  listBattles,
  listMyBattles,
  withdrawFromBattle,
} from "@/services/api";
import type { Battle } from "@/types/arena";

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The request failed. Please try again.";
}

export default function BattlesPage() {
  const { user, token, isLoading: isAuthLoading, authError } = useAuth();
  const [openBattles, setOpenBattles] = useState<Battle[]>([]);
  const [createdBattles, setCreatedBattles] = useState<Battle[]>([]);
  const [joinedBattles, setJoinedBattles] = useState<Battle[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [busyBattleId, setBusyBattleId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const open = await listBattles({ status: "OPEN" });
      setOpenBattles(open);

      if (token && user) {
        const [created, joined] = await Promise.all([
          listMyBattles(token, { view: "created" }),
          listMyBattles(token, { view: "joined" }),
        ]);
        setCreatedBattles(created);
        setJoinedBattles(joined);
      } else {
        setCreatedBattles([]);
        setJoinedBattles([]);
      }
    } catch (loadError: unknown) {
      setError(getErrorMessage(loadError));
    } finally {
      setIsLoading(false);
    }
  }, [token, user]);

  useEffect(() => {
    if (!isAuthLoading) void reload();
  }, [isAuthLoading, reload]);

  async function runAction(
    battle: Battle,
    successMessage: string,
    operation: (authToken: string) => Promise<Battle>,
  ) {
    if (!token) return;
    setBusyBattleId(battle.id);
    setError(null);
    setNotice(null);
    try {
      await operation(token);
      setNotice(successMessage);
      await reload();
    } catch (actionError: unknown) {
      setError(getErrorMessage(actionError));
    } finally {
      setBusyBattleId(null);
    }
  }

  return (
    <main data-arena-page className="mx-auto min-h-[70vh] max-w-7xl px-4 py-8 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">The arena</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Battles</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-stone-600">
            Browse open challenges, publish your own, and manage the battles you have joined.
          </p>
        </div>
        {user ? (
          <button
            type="button"
            onClick={() => setIsCreating((currentlyOpen) => !currentlyOpen)}
            className="rounded-full bg-ember px-6 py-3.5 text-sm font-bold text-white transition-colors hover:bg-orange-600"
          >
            + Create Battle
          </button>
        ) : (
          <Link
            href="/login"
            className="rounded-full bg-ember px-6 py-3.5 text-sm font-bold text-white transition-colors hover:bg-orange-600"
          >
            Sign in to create a battle
          </Link>
        )}
      </div>

      {authError && (
        <p role="status" className="mt-5 rounded-sm border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Could not verify your saved sign-in. {authError}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-5 rounded-sm border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-5 rounded-sm border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </p>
      )}

      {isCreating && token && user && (
        <div className="mt-10">
          <CreateBattleForm
            token={token}
            onCancel={() => setIsCreating(false)}
            onCreated={async (battle) => {
              setIsCreating(false);
              setNotice(`"${battle.title}" was published as an open global battle.`);
              await reload();
            }}
          />
        </div>
      )}

      <section className="mt-8">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ember">Join a challenge</p>
            <h2 className="mt-1 text-lg font-semibold">Open battles</h2>
          </div>
          <button
            type="button"
            onClick={() => void reload()}
            disabled={isLoading || isAuthLoading}
            className="rounded-full border border-stone-300 px-4 py-2 text-sm font-semibold text-ink hover:bg-stone-50 disabled:opacity-50"
          >
            Refresh
          </button>
        </div>
        {isAuthLoading || isLoading ? (
          <p className="rounded-sm border border-stone-200 bg-white p-5 text-sm text-stone-600">
            Loading battles...
          </p>
        ) : openBattles.length ? (
          <div className="space-y-4">
            {openBattles.map((battle) => (
              <BattleCard
                key={battle.id}
                battle={battle}
                currentUserId={user?.id}
                loginRequired={!user}
                action={
                  user && user.id !== battle.creatorUserId
                    ? {
                        label: "Accept battle",
                        onClick: () =>
                          void runAction(
                            battle,
                            "Battle accepted. The live session has not started.",
                            (authToken) => acceptBattle(authToken, battle.id),
                          ),
                      }
                    : undefined
                }
                actionBusy={busyBattleId === battle.id}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-sm border border-dashed border-stone-300 bg-white p-5 text-sm text-stone-600">
            No open battles are available right now.
          </p>
        )}
      </section>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ember">Your activity</p>
          <h2 className="mt-1 text-lg font-semibold">My battles</h2>
          {!user ? (
            <p className="mt-4 rounded-sm border border-dashed border-stone-300 bg-white p-5 text-sm leading-6 text-stone-600">
              <Link href="/login" className="font-bold text-ember underline">
                Sign in
              </Link>{" "}
              to see battles you created.
            </p>
          ) : isLoading || isAuthLoading ? (
            <p className="mt-4 text-sm text-stone-500">Loading your battles...</p>
          ) : createdBattles.length ? (
            <div className="mt-5 space-y-4">
              {createdBattles.map((battle) => (
                <BattleCard
                  key={battle.id}
                  battle={battle}
                  currentUserId={user.id}
                  action={
                    battle.status === "OPEN"
                      ? {
                          label: "Cancel battle",
                          onClick: () => {
                            if (window.confirm("Cancel this open battle?")) {
                              void runAction(
                                battle,
                                "Battle cancelled.",
                                (authToken) => cancelBattle(authToken, battle.id),
                              );
                            }
                          },
                        }
                      : undefined
                  }
                  actionBusy={busyBattleId === battle.id}
                />
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-sm border border-dashed border-stone-300 bg-white p-5 text-sm text-stone-600">
              You have not created any battles yet.
            </p>
          )}
        </section>

        <section>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ember">Accepted challenges</p>
          <h2 className="mt-1 text-lg font-semibold">Battles I have joined</h2>
          {!user ? (
            <p className="mt-4 rounded-sm border border-dashed border-stone-300 bg-white p-5 text-sm leading-6 text-stone-600">
              Sign in to see battles you have joined.
            </p>
          ) : isLoading || isAuthLoading ? (
            <p className="mt-4 text-sm text-stone-500">Loading joined battles...</p>
          ) : joinedBattles.length ? (
            <div className="mt-5 space-y-4">
              {joinedBattles.map((battle) => (
                <BattleCard
                  key={battle.id}
                  battle={battle}
                  currentUserId={user.id}
                  action={
                    battle.status === "ACCEPTED"
                      ? {
                          label: "Withdraw",
                          onClick: () =>
                            void runAction(
                              battle,
                              "You withdrew from the battle.",
                              (authToken) => withdrawFromBattle(authToken, battle.id),
                            ),
                        }
                      : undefined
                  }
                  actionBusy={busyBattleId === battle.id}
                />
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-sm border border-dashed border-stone-300 bg-white p-5 text-sm text-stone-600">
              You have not joined any battles yet.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
