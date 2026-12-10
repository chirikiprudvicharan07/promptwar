import { Compass, Search, ShieldCheck, ShieldAlert, KeyRound } from "lucide-react";

const DEMO_STEPS = [
  {
    title: "Candidate matching",
    detail:
      "A lost navy wallet and a found navy card holder share category, approximate time, and area. PostgreSQL/pgvector narrows candidates before the comparison stage.",
    icon: Search,
  },
  {
    title: "Private ownership check",
    detail:
      "The public listing never reveals the hidden lining mark. The claimant must provide it during verification; the server evaluates the answer without publishing the clue.",
    icon: ShieldCheck,
  },
  {
    title: "Fraud review",
    detail:
      "Repeated failures or answers copied from public listing text can flag a claim for human review instead of automatically banning the claimant.",
    icon: ShieldAlert,
  },
  {
    title: "Safe handover",
    detail:
      "After verification, the app can propose a staffed public meeting place and confirm collection with a one-time code.",
    icon: KeyRound,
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
          Read-Only Judge Demo — No Login Required
        </h2>
      </div>
      <p className="mt-1 text-sm text-slate-700">
        Illustrative walkthrough only: these are sample scenario details, not live user reports or
        generated AI results. Nothing is written to the database.
      </p>

      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">Sample demo identities</h3>
        <p className="mt-1 text-xs text-slate-600">
          Pick a persona from the header to explore the corresponding perspective. These are sample
          identities, not login accounts or credentials.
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

      <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {DEMO_STEPS.map((item, index) => {
          const Icon = item.icon;
          return (
            <li
              key={item.title}
              className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm"
            >
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-amber-900">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {index + 1}. {item.title}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-700">{item.detail}</p>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 rounded-lg bg-white/80 p-3 text-xs leading-relaxed text-slate-700">
        This deployment is in read-only demo mode. The persona selector changes the sample identity
        shown in the header; it does not sign in, access live records, or submit data.
      </p>
    </section>
  );
}
