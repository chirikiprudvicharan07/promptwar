"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, Loader2 } from "lucide-react";

interface BackendCapabilities {
  authenticationConfigured: boolean;
  supabaseServerConfigured: boolean;
  itemSchemaReady: boolean;
  geminiConfigured: boolean;
  appSecretPepperConfigured: boolean;
  reportSubmissionReady: boolean;
}

interface HealthResponse {
  capabilities?: Partial<BackendCapabilities>;
}

const CHECKS: Array<{ key: keyof BackendCapabilities; label: string }> = [
  { key: "authenticationConfigured", label: "Supabase authentication" },
  { key: "supabaseServerConfigured", label: "Server database credentials" },
  { key: "itemSchemaReady", label: "Database schema" },
  { key: "geminiConfigured", label: "Gemini AI services" },
  { key: "appSecretPepperConfigured", label: "Secure handover secret" },
];

export function BackendReadiness() {
  const [capabilities, setCapabilities] = useState<BackendCapabilities | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/health")
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Readiness check failed (${response.status}).`);
        }
        return (await response.json()) as HealthResponse;
      })
      .then((health) => {
        if (!active) return;
        const values = health.capabilities;
        if (!values) throw new Error("Backend readiness information is unavailable.");
        setCapabilities({
          authenticationConfigured: values.authenticationConfigured === true,
          supabaseServerConfigured: values.supabaseServerConfigured === true,
          itemSchemaReady: values.itemSchemaReady === true,
          geminiConfigured: values.geminiConfigured === true,
          appSecretPepperConfigured: values.appSecretPepperConfigured === true,
          reportSubmissionReady: values.reportSubmissionReady === true,
        });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Could not check backend readiness.");
      });

    return () => {
      active = false;
    };
  }, []);

  const ready = capabilities?.reportSubmissionReady === true;

  return (
    <section
      aria-labelledby="backend-readiness-heading"
      aria-busy={capabilities === null && error === null}
      className={`rounded-xl border p-4 ${
        ready ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"
      }`}
    >
      <div className="flex items-start gap-3">
        {capabilities === null && error === null ? (
          <Loader2
            className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-slate-600"
            aria-hidden="true"
          />
        ) : ready ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
        ) : (
          <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <h2 id="backend-readiness-heading" className="text-sm font-bold text-slate-900">
            {capabilities === null && error === null
              ? "Checking live service readiness…"
              : ready
                ? "Live report backend ready"
                : "Interactive demo ready · live reports unavailable"}
          </h2>
          <p
            className="mt-1 text-xs leading-relaxed text-slate-700"
            role="status"
            aria-live="polite"
          >
            {error
              ? `${error} The sample walkthrough remains available below.`
              : ready
                ? "Supabase, the item schema, Gemini, and the secure handover secret are configured. The walkthrough below remains sample data."
                : "The walkthrough below is a simulation. Live submissions require Supabase server credentials, the database schema, Gemini, and a secure handover secret."}
          </p>
          {capabilities && (
            <ul className="mt-3 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
              {CHECKS.map(({ key, label }) => (
                <li key={key} className={capabilities[key] ? "text-emerald-900" : "text-amber-950"}>
                  <span aria-hidden="true">{capabilities[key] ? "✓" : "○"}</span> {label}:{" "}
                  {capabilities[key] ? "ready" : "not configured"}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
