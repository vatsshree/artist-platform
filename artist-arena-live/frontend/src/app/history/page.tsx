"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BattleCard } from "@/components/BattleCard";
import { useAuth } from "@/context/AuthContext";
import { listBattles } from "@/services/api";
import type { Battle } from "@/types/arena";

const PAGE_SIZE = 4;

function mergeUniqueBattles(existing: Battle[], incoming: Battle[]): Battle[] {
  const seen = new Set(existing.map((item) => item.id));
  const next = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      next.push(item);
    }
  }
  return next;
}

export default function HistoryPage() {
  const { user } = useAuth();
  const [battles, setBattles] = useState<Battle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    listBattles({ status: "COMPLETED", limit: PAGE_SIZE, offset: 0 })
      .then((items) => {
        if (!active) return;
        setBattles(items);
        setLoading(false);
        setHasMore(items.length === PAGE_SIZE);
        setError(null);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setBattles([]);
        setLoading(false);
        setHasMore(false);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load battle history.",
        );
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleLoadMore() {
    setLoadingMore(true);
    setError(null);
    try {
      const nextItems = await listBattles({
        status: "COMPLETED",
        limit: PAGE_SIZE,
        offset: battles.length,
      });
      setBattles((prev) => mergeUniqueBattles(prev, nextItems));
      setHasMore(nextItems.length === PAGE_SIZE);
    } catch (loadError: unknown) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load more battles.",
      );
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <main data-arena-page className="mx-auto min-h-[70vh] max-w-7xl px-4 py-8 md:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">Past moments</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">History</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-stone-600">
        Browse completed public battles. Any signed-in user can select a completed battle to view
        both permanent artworks, independent AI judging scores, and audience voting results.
      </p>

      {!user && (
        <div className="mt-5 rounded-sm border border-stone-200 bg-white p-4 text-sm text-stone-600">
          <Link href="/login" className="font-semibold text-ember hover:underline">
            Sign in
          </Link>{" "}
          to open completed battle artworks and full results.
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-6 rounded-sm border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </p>
      )}

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Completed Battles</h2>
        {loading ? (
          <p className="mt-4 rounded-sm border border-stone-200 bg-white p-5 text-sm text-stone-600">
            Loading battle history...
          </p>
        ) : battles.length ? (
          <>
            <div className="mt-5 space-y-4">
              {battles.map((battle) => (
                <BattleCard key={battle.id} battle={battle} currentUserId={user?.id} />
              ))}
            </div>
            {hasMore && (
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => void handleLoadMore()}
                  disabled={loadingMore}
                  className="rounded-full border border-stone-300 bg-white px-5 py-2 text-sm font-semibold text-ink transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loadingMore ? "Loading..." : "Load More"}
                </button>
              </div>
            )}
          </>
        ) : !error ? (
          <p className="mt-4 rounded-sm border border-dashed border-stone-300 bg-white p-5 text-sm text-stone-600">
            There are no completed battles to show yet.
          </p>
        ) : null}
      </section>
    </main>
  );
}
