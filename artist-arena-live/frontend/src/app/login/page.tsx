"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/context/AuthContext";

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      router.replace("/battles");
    } catch (loginError: unknown) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Could not sign in. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main data-arena-page className="mx-auto flex min-h-[70vh] max-w-5xl items-center px-4 py-8 md:px-6">
      <section className="mx-auto w-full max-w-xl rounded-sm border border-stone-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">Artist Arena account</p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">Sign in</h1>
        <p className="mt-3 text-sm leading-6 text-stone-600">
          Sign in with your Artist Platform account.
        </p>

        {user ? (
          <div className="mt-6 rounded-sm border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            You are signed in as <strong>{user.username}</strong>.{" "}
            <Link href="/battles" className="font-bold underline">
              Go to Battles
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-2 block text-sm font-bold">Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-ember"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-bold">Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-ember"
              />
            </label>
            {error && (
              <p role="alert" className="rounded-sm border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={isLoading || isSubmitting}
              className="w-full rounded-full bg-ember px-6 py-3.5 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? "Signing in..." : "Sign in with Artist Platform"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
