"use client";

import React, { useEffect, useState } from "react";
import { MapPin, KeyRound, CheckCircle2, ShieldAlert } from "lucide-react";
import type { StoredClaim } from "@/repositories/claimRepo";
import type { PublicVenueSuggestion } from "@/domain/handover";

interface HandoverPanelProps {
  claim: StoredClaim;
  isClaimant: boolean;
  isFinder: boolean;
  claimantHandoverOtp: string | null;
  getIdToken: () => Promise<string | null>;
  onUpdated: () => Promise<void>;
}

export function HandoverPanel({
  claim,
  isClaimant,
  isFinder,
  claimantHandoverOtp,
  getIdToken,
  onUpdated,
}: HandoverPanelProps) {
  const [venueName, setVenueName] = useState("Central Transit Security & Lost Property Desk");
  const [venueAddress, setVenueAddress] = useState(
    "Main Concourse Level 1, Gate B Information Booth"
  );
  const [lat, setLat] = useState(37.7897);
  const [lng, setLng] = useState(-122.4014);
  const [scheduledWindow, setScheduledWindow] = useState("Tomorrow 12:00 PM – 1:00 PM");
  const [otpInput, setOtpInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (claim.status !== "VERIFIED") return;
    let cancelled = false;
    async function loadSuggestion() {
      const token = await getIdToken();
      if (!token || cancelled) return;
      const res = await fetch(`/api/claims/${encodeURIComponent(claim.id)}/handover`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as { suggestion?: PublicVenueSuggestion };
      if (!cancelled && json.suggestion) {
        setVenueName(json.suggestion.venueName);
        setVenueAddress(json.suggestion.venueAddress);
        setLat(json.suggestion.lat);
        setLng(json.suggestion.lng);
      }
    }
    void loadSuggestion();
    return () => {
      cancelled = true;
    };
  }, [claim.id, claim.status, getIdToken]);

  async function handlePropose(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/claims/${encodeURIComponent(claim.id)}/handover`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          venueName,
          venueAddress,
          lat,
          lng,
          scheduledWindow,
        }),
      });
      const json = (await res.json()) as { error?: { message: string } };
      if (!res.ok) throw new Error(json.error?.message || "Failed to schedule handover.");
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to schedule handover.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/claims/${encodeURIComponent(claim.id)}/handover`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ otpCode: otpInput.trim() }),
      });
      const json = (await res.json()) as { error?: { message: string } };
      if (!res.ok) throw new Error(json.error?.message || "Failed to confirm handover code.");
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid code.");
    } finally {
      setBusy(false);
    }
  }

  if (
    claim.status !== "VERIFIED" &&
    claim.status !== "HANDOVER_SCHEDULED" &&
    claim.status !== "RECOVERED"
  ) {
    return null;
  }

  return (
    <section
      aria-labelledby="handover-heading"
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-5 w-5 text-amber-700" aria-hidden="true" />
          <h2 id="handover-heading" className="text-lg font-bold text-slate-900">
            Safe Public Handover
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Emails &amp; phone numbers are never shared</span>
        </span>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
          {error}
        </p>
      )}

      {claim.status === "VERIFIED" && (
        <form onSubmit={(e) => void handlePropose(e)} className="space-y-4">
          <p className="text-sm text-slate-700">
            Suggested safe public venue near the midpoint of the lost and found locations:
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="handover-venue"
                className="block text-xs font-semibold text-slate-700"
              >
                Public Venue Name *
              </label>
              <input
                id="handover-venue"
                type="text"
                required
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="handover-window"
                className="block text-xs font-semibold text-slate-700"
              >
                Meeting Time Window *
              </label>
              <input
                id="handover-window"
                type="text"
                required
                value={scheduledWindow}
                onChange={(e) => setScheduledWindow(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="handover-address"
                className="block text-xs font-semibold text-slate-700"
              >
                Public Venue Address / Desk *
              </label>
              <input
                id="handover-address"
                type="text"
                required
                value={venueAddress}
                onChange={(e) => setVenueAddress(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:bg-slate-400"
          >
            {busy ? "Scheduling…" : "Schedule Safe Public Handover"}
          </button>
        </form>
      )}

      {claim.status === "HANDOVER_SCHEDULED" && claim.handover && (
        <div className="space-y-4">
          <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-slate-600">Venue</dt>
              <dd className="font-semibold text-slate-900">{claim.handover.venueName}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-600">Time Window</dt>
              <dd className="font-semibold text-slate-900">{claim.handover.scheduledWindow}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold text-slate-600">Public Address</dt>
              <dd className="text-slate-900">{claim.handover.venueAddress}</dd>
            </div>
          </dl>

          {isClaimant && claimantHandoverOtp && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>Your One-Time Recovery Code</span>
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-slate-900">
                {claimantHandoverOtp}
              </p>
              <p className="mt-1 text-xs text-amber-950">
                Share this 6-digit code in person with the finder at the public meeting desk to mark
                the item RECOVERED.
              </p>
            </div>
          )}

          {isFinder && (
            <form
              onSubmit={(e) => void handleConfirmOtp(e)}
              className="space-y-3 border-t border-slate-100 pt-3"
            >
              <div>
                <label
                  htmlFor="handover-otp-input"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Enter Owner&apos;s 6-Digit One-Time Code *
                </label>
                <input
                  id="handover-otp-input"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="6-digit code"
                  className="mt-1 w-48 rounded-lg border border-slate-300 px-3 py-2 font-mono text-base tracking-widest text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-400"
              >
                {busy ? "Confirming…" : "Confirm Handover & Mark Recovered"}
              </button>
            </form>
          )}
        </div>
      )}

      {claim.status === "RECOVERED" && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-950">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          <span>Item successfully recovered and case closed!</span>
        </div>
      )}
    </section>
  );
}
