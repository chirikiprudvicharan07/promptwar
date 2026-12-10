"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";

export function AuthForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const { configured, loading, user, signInWithPassword, signUpWithPassword } = useAuth();
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (user) {
    return (
      <div className="space-y-4">
        <p role="status">You are signed in. Continue to your report.</p>
        <button
          type="button"
          onClick={() => router.replace(nextPath)}
          className="rounded-lg bg-amber-700 px-4 py-2 font-semibold text-white hover:bg-amber-800"
        >
          Continue
        </button>
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      if (mode === "signIn") {
        await signInWithPassword(email.trim(), password);
        router.replace(nextPath);
      } else {
        const result = await signUpWithPassword(email.trim(), password);
        if (result.requiresEmailConfirmation) {
          setMessage("Check your email to confirm your account, then sign in to continue.");
        } else {
          router.replace(nextPath);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {!configured && (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          Supabase is not configured for this deployment. Add the public Supabase URL and key before
          signing in.
        </p>
      )}

      <div className="flex gap-2" role="group" aria-label="Authentication mode">
        <button
          type="button"
          aria-pressed={mode === "signIn"}
          onClick={() => {
            setMode("signIn");
            setError(null);
            setMessage(null);
          }}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${
            mode === "signIn" ? "bg-slate-900 text-white" : "border border-slate-300 bg-white"
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          aria-pressed={mode === "signUp"}
          onClick={() => {
            setMode("signUp");
            setError(null);
            setMessage(null);
          }}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${
            mode === "signUp" ? "bg-slate-900 text-white" : "border border-slate-300 bg-white"
          }`}
        >
          Create account
        </button>
      </div>

      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        <div>
          <label htmlFor="auth-email" className="block text-sm font-semibold">
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="auth-password" className="block text-sm font-semibold">
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === "signIn" ? "current-password" : "new-password"}
            required
            minLength={8}
            maxLength={72}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
          <p className="mt-1 text-xs text-slate-600">Use at least 8 characters.</p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm">
            {error}
          </p>
        )}
        {message && (
          <p
            role="status"
            className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm"
          >
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={!configured || loading || busy}
          className="w-full rounded-lg bg-amber-700 px-4 py-2.5 font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {busy ? "Please wait…" : mode === "signIn" ? "Sign in" : "Create account"}
        </button>
      </form>

      <p className="text-sm text-slate-700">
        <Link href="/" className="font-semibold text-amber-800 underline">
          Return to the demo
        </Link>
      </p>
    </div>
  );
}
