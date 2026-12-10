import Link from "next/link";
import { Compass, Mic, Route, FileSearch, Sparkles, ShieldAlert } from "lucide-react";

const DEMO_STEPS = [
  {
    step: "1. Voice Report (0:00–0:25)",
    title: "Local-Language Voice Intake",
    detail:
      "Open Report Item, speak in any language (or attach audio), review the English translation, and notice audio is discarded immediately.",
    href: "/report?type=LOST",
    cta: "Try Voice Reporting",
    icon: Mic,
  },
  {
    step: "2. Route-Aware Search (0:25–0:50)",
    title: "Journey Stops & Drop Zone",
    detail:
      "Add ordered journey stops with times on a Lost report (no map required). Matching scores candidates along the entire path.",
    href: "/report?type=LOST",
    cta: "Add Route Stops",
    icon: Route,
  },
  {
    step: "3. Detective Case File (0:50–1:15)",
    title: "Evidence For, Against & Missing Clues",
    detail:
      "Click 'Load Sample Judge Cases' below, open the Wallet or Headphones item, and inspect its deterministic Case File.",
    href: "/#case-board-heading",
    cta: "Open Case Board",
    icon: FileSearch,
  },
  {
    step: "4. Best Question (1:15–1:40)",
    title: "Narrow Close Candidates",
    detail:
      "On the seeded Headphones case, answer the Detective's separating colour question to see confidence deltas update live.",
    href: "/#case-board-heading",
    cta: "Inspect Headphones Case",
    icon: Sparkles,
  },
  {
    step: "5. Fraud Shield & Handover (1:40–2:00)",
    title: "Human Review & 6-Digit OTP",
    detail:
      "Visit Review Queue to inspect Fraud Shield flags (never auto-banned), then claim & verify the seeded Wallet to test OTP handover.",
    href: "/review",
    cta: "Open Review Queue",
    icon: ShieldAlert,
  },
] as const;

export function GuidedDemoPanel() {
  return (
    <section
      aria-labelledby="guided-demo-heading"
      className="rounded-2xl border border-amber-200 bg-amber-50/60 p-6"
    >
      <div className="flex items-center gap-2">
        <Compass className="h-5 w-5 text-amber-800" aria-hidden="true" />
        <h2 id="guided-demo-heading" className="text-lg font-bold text-slate-900">
          2-Minute Guided Judge Demo (All 5 Detective Features)
        </h2>
      </div>
      <p className="mt-1 text-xs text-slate-700">
        Sign in with Google, click &ldquo;Load Sample Judge Cases&rdquo; on the Case Board, and
        follow steps 1–5 to test both Loser and Finder perspectives from one account.
      </p>

      <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {DEMO_STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <li
              key={item.step}
              className="flex flex-col justify-between rounded-xl border border-amber-200 bg-white p-4 shadow-sm"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.step}</span>
                </div>
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                <p className="text-xs text-slate-700">{item.detail}</p>
              </div>
              <Link
                href={item.href}
                className="mt-3 inline-block text-xs font-semibold text-amber-800 underline hover:text-amber-950"
              >
                {item.cta} →
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
