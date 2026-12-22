"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

const navigation = [
  { label: "Home", href: "/" },
  { label: "Battles", href: "/battles" },
  { label: "Watch Live", href: "/watch" },
  { label: "History", href: "/history" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const { user, isLoading, logout } = useAuth();

  return (
    <header className="border-b-2 border-ember bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 md:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Artist Arena Live home">
          <span className="relative block h-[52px] w-40 overflow-hidden">
            <Image
              src="/images/nav_bar_logo.png"
              alt="Artist Arena"
              fill
              priority
              sizes="160px"
              className="object-cover object-[center_40%]"
            />
          </span>
          <span className="text-xs font-bold uppercase tracking-wide text-ember">Live</span>
        </Link>
        <nav aria-label="Main navigation" className="order-3 flex w-full items-center gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {navigation.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm font-medium transition-colors sm:px-4 ${
                  active
                    ? "border-b-2 border-ember text-ink"
                    : "text-stone-600 hover:text-ember"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex shrink-0 items-center gap-3 text-sm">
          {isLoading ? (
            <span className="text-black/45">Checking session...</span>
          ) : user ? (
            <>
              <span className="hidden max-w-36 truncate font-medium text-stone-600 sm:inline">
                @{user.username}
              </span>
              <button
                type="button"
                onClick={logout}
                className="rounded-full border border-stone-300 px-4 py-2 font-semibold text-ink transition-colors hover:bg-stone-50"
              >
                Sign out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-full bg-ink px-4 py-2 font-semibold text-white transition-colors hover:bg-ink/80"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
