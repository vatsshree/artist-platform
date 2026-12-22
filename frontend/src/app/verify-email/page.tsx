'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/context/AuthContext';
import { resendVerificationApi, verifyEmailApi } from '@/lib/api';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Email verification failed.';
}

export default function VerifyEmailPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const queryEmail = params.get('email');
    const cooldown = Number(params.get('cooldown'));
    if (queryEmail) setEmail(queryEmail);
    if (Number.isInteger(cooldown) && cooldown > 0) {
      setResendSeconds(Math.min(cooldown, 60));
    }
  }, []);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(
      () => setResendSeconds((seconds) => Math.max(0, seconds - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setIsVerifying(true);
    try {
      const result = await verifyEmailApi({ email: email.trim(), code });
      login(result.accessToken, result.user);
      router.replace('/');
    } catch (verificationError: unknown) {
      setError(getErrorMessage(verificationError));
    } finally {
      setIsVerifying(false);
    }
  }

  async function handleResend() {
    setError(null);
    setNotice(null);
    setIsResending(true);
    try {
      await resendVerificationApi(email.trim());
      setResendSeconds(60);
      setNotice('If this account needs verification, a code has been sent.');
    } catch (resendError: unknown) {
      setError(getErrorMessage(resendError));
      setResendSeconds(60);
    } finally {
      setIsResending(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-slate-100 text-[#3A1C0E]">
      <section className="w-full max-w-xl rounded-sm border border-stone-200 bg-white p-8 shadow-lg">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#F26522]">
          Artist Arena account
        </p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">
          Verify your email
        </h1>
        <p className="mt-3 text-sm leading-6 text-stone-600">
          Enter the six-digit code sent to your email address to finish creating
          your account.
        </p>

        <form onSubmit={handleVerify} className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-2 block text-sm font-bold">Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 outline-none focus:border-[#F26522]"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-bold">
              Six-digit code
            </span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
              }
              className="w-full rounded-sm border border-stone-300 bg-slate-50 px-3 py-2.5 text-center text-xl tracking-[0.4em] outline-none focus:border-[#F26522]"
            />
          </label>

          {error && (
            <p
              role="alert"
              className="rounded-sm border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-sm text-emerald-800">
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={isVerifying || code.length !== 6}
            className="w-full rounded-full bg-[#F26522] px-6 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isVerifying ? 'Verifying...' : 'Verify email'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => void handleResend()}
          disabled={isResending || resendSeconds > 0 || !email.trim()}
          className="mt-4 w-full rounded-full border border-stone-300 px-6 py-3 text-sm font-semibold text-[#3A1C0E] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isResending
            ? 'Sending code...'
            : resendSeconds > 0
              ? `Resend code in ${resendSeconds}s`
              : 'Resend verification code'}
        </button>

        <p className="mt-5 text-center text-sm text-stone-600">
          <Link href="/login" className="font-semibold text-[#F26522] underline">
            Back to sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
