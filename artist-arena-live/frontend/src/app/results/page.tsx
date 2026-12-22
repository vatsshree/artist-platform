import Link from "next/link";

export default function ResultsPage() {
  return (
    <main data-arena-page className="min-h-[70vh] px-4 py-8 md:px-6">
      <div className="mx-auto max-w-7xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">The verdict</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Battle results
        </h1>
        <section className="mt-6 max-w-3xl rounded-sm border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
          <p className="text-sm leading-6 text-stone-600">
            Any authenticated user can view permanent artworks, AI judging scores, and independent
            audience voting results on any completed public battle&apos;s page.
          </p>
          <div className="mt-4">
            <Link
              href="/history"
              className="inline-block rounded-full bg-ember px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600"
            >
              Browse Completed Battles
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
