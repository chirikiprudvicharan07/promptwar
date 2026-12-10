import Link from "next/link";
import { ShieldCheck, Sparkles, MapPin, ArrowRight } from "lucide-react";
import { CaseBoard } from "@/components/CaseBoard";
import { GuidedDemoPanel } from "@/components/GuidedDemoPanel";
import { BackendReadiness } from "@/components/BackendReadiness";

export default function HomePage() {
  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="max-w-3xl space-y-4">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>AI-Powered Staged Matching &amp; Verified Handover</span>
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Reunite lost belongings without exposing private details.
          </h1>
          <p className="text-base leading-relaxed text-slate-700">
            Find belongings through staged matching, private ownership verification, and safe
            handover. Explore the complete sample flow in the interactive walkthrough; live reports
            become available when the backend services are configured.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/report?type=LOST"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <span>Report Lost Item</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/report?type=FOUND"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100"
            >
              <span>Report Found Item</span>
            </Link>
          </div>
        </div>
      </section>

      <BackendReadiness />

      <section aria-labelledby="how-it-works-heading" className="grid gap-4 sm:grid-cols-3">
        <h2 id="how-it-works-heading" className="sr-only">
          How The Lost &amp; Found Detective Works
        </h2>
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 inline-flex rounded-lg bg-slate-100 p-2 text-slate-900">
            <MapPin className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">1. Staged Matching</h3>
          <p className="mt-1.5 text-sm text-slate-700">
            Deterministic category, time, and distance filters narrow candidates before pgvector
            search and top-5 Gemini visual comparison.
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 inline-flex rounded-lg bg-slate-100 p-2 text-slate-900">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">2. Zero-Leak Verification</h3>
          <p className="mt-1.5 text-sm text-slate-700">
            Serial numbers, inner marks, and full found photos stay hidden on the server until a
            claimant passes 2–3 challenge questions.
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 inline-flex rounded-lg bg-slate-100 p-2 text-slate-900">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">3. Safe Public Handover</h3>
          <p className="mt-1.5 text-sm text-slate-700">
            An explicit state-machine agent proposes a safe public venue and confirms recovery using
            a one-time code—never sharing emails or phone numbers.
          </p>
        </article>
      </section>

      <GuidedDemoPanel />

      <CaseBoard />
    </div>
  );
}
