"use client";

import { useState, type FormEvent } from "react";
import {
  Compass,
  Search,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  CheckCircle2,
  RotateCcw,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";

const DEMO_STEPS = [
  { title: "Candidate match", icon: Search },
  { title: "Private ownership check", icon: ShieldCheck },
  { title: "Fraud review", icon: ShieldAlert },
  { title: "Safe handover", icon: KeyRound },
] as const;

const SAMPLE_OTP = "482910";

export function GuidedDemoPanel() {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState("");
  const [otp, setOtp] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const complete = step === DEMO_STEPS.length;

  function advance() {
    setError("");
    setMessage("");
    setStep((current) => Math.min(current + 1, DEMO_STEPS.length));
  }

  function reset() {
    setStep(0);
    setAnswer("");
    setOtp("");
    setMessage("");
    setError("");
  }

  function verifyAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = answer.trim().toLowerCase().replace(/\s+/g, " ");
    if (!normalized.includes("green") || !normalized.includes("metro card")) {
      setError("That sample answer does not match. Try the clue shared by the item owner.");
      return;
    }
    setError("");
    setMessage(
      "Sample ownership verified. The private clue was checked without showing it on the public listing."
    );
    setStep(2);
  }

  function confirmOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (otp.trim() !== SAMPLE_OTP) {
      setError("That sample code is incorrect. Use the code shown below.");
      return;
    }
    setError("");
    setMessage("");
    setStep(DEMO_STEPS.length);
  }

  const CurrentIcon =
    step >= DEMO_STEPS.length
      ? CheckCircle2
      : step === 0
        ? Search
        : step === 1
          ? ShieldCheck
          : step === 2
            ? ShieldAlert
            : KeyRound;

  return (
    <section
      aria-labelledby="guided-demo-heading"
      className="rounded-2xl border border-amber-200 bg-amber-50/60 p-6"
    >
      <div className="flex items-center gap-2">
        <Compass className="h-5 w-5 text-amber-800" aria-hidden="true" />
        <h2 id="guided-demo-heading" className="text-lg font-bold text-slate-900">
          Interactive Judge Walkthrough
        </h2>
      </div>
      <p className="mt-1 text-sm text-slate-700">
        Try the matching, private verification, fraud review, and handover flow without creating an
        account.
      </p>
      <p className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-sky-950">
        This is a clearly labeled simulation using fictional sample data. It does not call AI,
        access the database, create reports, send messages, or perform a real handover.
      </p>

      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">Sample demo identities</h3>
        <p className="mt-1 text-xs text-slate-600">
          These sample identities are not login accounts or credentials; they are labels for this
          fictional walkthrough.
        </p>
        <ul className="mt-2 grid gap-2 text-sm text-slate-800 sm:grid-cols-3">
          <li>
            Owner: <code>owner@demo.example.com</code>
          </li>
          <li>
            Finder: <code>finder@demo.example.com</code>
          </li>
          <li>
            Reviewer: <code>reviewer@demo.example.com</code>
          </li>
        </ul>
      </div>

      <ol
        aria-label="Sample recovery progress"
        className="mt-4 grid gap-2 sm:grid-cols-4"
        aria-current={complete ? undefined : "step"}
      >
        {DEMO_STEPS.map((item, index) => {
          const isComplete = complete || step > index;
          const isCurrent = step === index;
          return (
            <li
              key={item.title}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex items-center gap-2 rounded-lg border p-3 text-xs font-semibold ${
                isCurrent
                  ? "border-amber-500 bg-white text-amber-950"
                  : isComplete
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "border-slate-200 bg-white/70 text-slate-600"
              }`}
            >
              <span aria-hidden="true">{isComplete ? "✓" : index + 1}</span>
              <span>{item.title}</span>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 rounded-xl border border-amber-200 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="rounded-lg bg-amber-100 p-2 text-amber-900">
            <CurrentIcon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-slate-900">
              {complete
                ? "Sample recovery complete"
                : (DEMO_STEPS[step]?.title ?? "Sample recovery")}
            </h3>

            {step === 0 && (
              <div className="mt-3 space-y-3">
                <p className="text-sm text-slate-700">
                  A navy Bellroy wallet was reported lost near Central Transit Hub. A dark blue
                  wallet was found nearby around the same time.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Evidence supporting a match
                    </p>
                    <p className="mt-1 text-sm text-slate-800">
                      Same item category, similar brand and colour, close location, compatible time.
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Privacy boundary
                    </p>
                    <p className="mt-1 text-sm text-slate-800">
                      The owner’s hidden transit-card clue and the found item’s private photo are
                      not shown to claimants.
                    </p>
                  </div>
                </div>
                <p className="text-sm font-bold text-emerald-800">
                  Illustrative match confidence: 96%
                </p>
                <button
                  type="button"
                  onClick={advance}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Run sample match <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {step === 1 && (
              <form onSubmit={verifyAnswer} className="mt-3 space-y-3">
                <p className="text-sm text-slate-700">
                  The owner is asked for a detail that is hidden from the public listing:
                </p>
                <label htmlFor="demo-ownership-answer" className="block text-sm font-semibold">
                  What was inside the wallet?
                </label>
                <input
                  id="demo-ownership-answer"
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  autoComplete="off"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Enter the owner’s private clue"
                />
                <p className="text-xs text-slate-600">
                  Sample answer: green metro card. This is fictional training data.
                </p>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Check sample answer <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            )}

            {step === 2 && (
              <div className="mt-3 space-y-3">
                <p className="text-sm text-slate-700">
                  A different claimant repeatedly submits answers copied from the public listing.
                  The fraud shield flags the pattern for a human reviewer instead of automatically
                  banning the person.
                </p>
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                  <strong>Review signal:</strong> repeated failed attempts and public-text overlap.
                  Private ownership clues remain protected.
                </div>
                <button
                  type="button"
                  onClick={advance}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Continue to sample handover <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {step === 3 && (
              <form onSubmit={confirmOtp} className="mt-3 space-y-3">
                <p className="text-sm text-slate-700">
                  After ownership is verified, the participants choose a staffed public pickup
                  point. A one-time code confirms the sample item was returned.
                </p>
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Suggested safe location
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    Central Transit Security &amp; Lost Property Desk
                  </p>
                </div>
                <label htmlFor="demo-handover-code" className="block text-sm font-semibold">
                  Sample one-time code
                </label>
                <input
                  id="demo-handover-code"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tracking-widest"
                  placeholder="6-digit code"
                />
                <p className="text-xs text-slate-600">
                  Fictional demo code: <code>{SAMPLE_OTP}</code>
                </p>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Confirm sample handover <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            )}

            {complete && (
              <div className="mt-3 space-y-3">
                <p className="text-sm text-slate-700">
                  The fictional wallet is marked recovered in this walkthrough. In a configured live
                  deployment, this final state follows verified ownership and code confirmation.
                </p>
                <p className="font-semibold text-emerald-800">
                  No real account or database was changed.
                </p>
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" /> Replay walkthrough
                </button>
              </div>
            )}
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900"
          >
            {error}
          </p>
        )}
        {message && (
          <p
            role="status"
            aria-live="polite"
            className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
          >
            {message}
          </p>
        )}
      </div>

      {step > 0 && !complete && (
        <button
          type="button"
          onClick={() => {
            setStep((current) => Math.max(current - 1, 0));
            setError("");
            setMessage("");
          }}
          className="mt-3 inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-slate-700 hover:bg-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Previous step
        </button>
      )}
    </section>
  );
}
