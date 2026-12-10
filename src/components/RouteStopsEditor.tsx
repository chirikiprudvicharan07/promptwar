"use client";

import React from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Route } from "lucide-react";
import type { RouteStop } from "@/domain/schemas";

const STOP_PRESETS: ReadonlyArray<{ label: string; lat: number; lng: number }> = [
  { label: "Civic Library — North Entrance", lat: 37.7786, lng: -122.4159 },
  { label: "Central Transit Hub — Main Concourse", lat: 37.7897, lng: -122.4014 },
  { label: "Waterfront Ferry Terminal", lat: 37.7955, lng: -122.3937 },
  { label: "University Student Union Plaza", lat: 37.7219, lng: -122.4782 },
];

interface RouteStopsEditorProps {
  stops: RouteStop[];
  onChange: (next: RouteStop[]) => void;
}

export function RouteStopsEditor({ stops, onChange }: RouteStopsEditorProps) {
  function addStop() {
    const preset = STOP_PRESETS[stops.length % STOP_PRESETS.length]!;
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    onChange([
      ...stops,
      {
        order: stops.length + 1,
        label: preset.label,
        lat: preset.lat,
        lng: preset.lng,
        visitedAt: new Date().toISOString(),
      },
    ]);
  }

  function updateStop(index: number, patch: Partial<RouteStop>) {
    const next = stops.map((stop, i) => (i === index ? { ...stop, ...patch } : stop));
    onChange(next.map((s, i) => ({ ...s, order: i + 1 })));
  }

  function moveStop(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= stops.length) return;
    const copy = [...stops];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    onChange(copy.map((s, i) => ({ ...s, order: i + 1 })));
  }

  function removeStop(index: number) {
    const next = stops.filter((_, i) => i !== index).map((s, i) => ({ ...s, order: i + 1 }));
    onChange(next);
  }

  return (
    <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-900">
        Journey / Route-Aware Search (Optional Text Route List)
      </legend>
      <p className="text-xs text-slate-700">
        Mark the places you visited in order with rough times. Candidates are scored against your
        entire route—no map required and no extra AI calls.
      </p>

      {stops.length > 0 && (
        <ol className="space-y-3" aria-label="Ordered journey stops">
          {stops.map((stop, idx) => (
            <li
              key={`${stop.order}-${idx}`}
              className="space-y-2 rounded-lg border border-slate-200 bg-white p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900">
                  <Route className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                  <span>Stop #{stop.order}</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Move stop ${stop.order} up`}
                    disabled={idx === 0}
                    onClick={() => moveStop(idx, -1)}
                    className="rounded border border-slate-200 p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move stop ${stop.order} down`}
                    disabled={idx === stops.length - 1}
                    onClick={() => moveStop(idx, 1)}
                    className="rounded border border-slate-200 p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove stop ${stop.order}`}
                    onClick={() => removeStop(idx)}
                    className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={`stop-label-${idx}`}
                    className="block text-[11px] font-semibold text-slate-700"
                  >
                    Place Name
                  </label>
                  <input
                    id={`stop-label-${idx}`}
                    type="text"
                    required
                    value={stop.label}
                    onChange={(e) => updateStop(idx, { label: e.target.value })}
                    className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`stop-time-${idx}`}
                    className="block text-[11px] font-semibold text-slate-700"
                  >
                    Visited At (ISO / Rough Time)
                  </label>
                  <input
                    id={`stop-time-${idx}`}
                    type="datetime-local"
                    value={stop.visitedAt.slice(0, 16)}
                    onChange={(e) =>
                      updateStop(idx, {
                        visitedAt: new Date(e.target.value).toISOString(),
                      })
                    }
                    className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      <button
        type="button"
        disabled={stops.length >= 10}
        onClick={addStop}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 disabled:opacity-50"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Add Journey Stop</span>
      </button>
    </fieldset>
  );
}
