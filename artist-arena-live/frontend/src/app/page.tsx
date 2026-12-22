"use client";

import Link from "next/link";
import { useAuth } from "@/context/AuthContext";

export default function HomePage() {
  const { user, isLoading } = useAuth();

  return (
    <main>
      <section className="bg-[#171717] text-white">
        <div className="mx-auto grid min-h-[620px] max-w-7xl items-center px-5 py-16 sm:px-8 sm:py-20">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.28em] text-ember">
              A new kind of art stage
            </p>
            <h1 className="mt-6 text-5xl font-bold leading-[0.98] tracking-tight sm:text-7xl">
              Make it live.
              <br />
              <span className="text-ember">Make it yours.</span>
            </h1>
            <p className="mt-7 max-w-2xl text-base leading-7 text-white/70 sm:text-lg">
              A dedicated home for live creative competition. Artists make, audiences watch, and
              every perspective gets its own voice.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/battles"
                className="rounded-full bg-ember px-6 py-3.5 text-sm font-bold text-white transition-colors hover:bg-orange-600"
              >
                Explore the arena
              </Link>
              <Link
                href="/watch"
                className="rounded-full border border-white/20 px-6 py-3.5 text-sm font-bold text-white transition-colors hover:bg-white/10"
              >
                Discover live viewing
              </Link>
            </div>
            <p className="mt-4 text-sm text-white/65" role="status">
              {isLoading
                ? "Checking your Artist Arena session..."
                : user
                  ? `Signed in as @${user.username}`
                  : "Sign in with your Artist Arena account to create or join battles."}
            </p>
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-4 px-4 py-10 sm:px-8 md:grid-cols-3">
        {[
          ["01", "Artists in focus", "A dedicated space to create and accept artist challenges."],
          ["02", "Audiences welcome", "Browse battles marked live; streaming is the next stage."],
          ["03", "Every voice matters", "Completed battles appear without invented results or scores."],
        ].map(([number, title, description]) => (
          <article
            key={number}
            className="rounded-lg border border-stone-200 bg-white p-6 shadow-sm transition-colors hover:border-ember hover:bg-orange-50/30"
          >
            <span className="text-xs font-bold text-ember">{number}</span>
            <h2 className="mt-4 text-base font-semibold text-ink">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">{description}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
