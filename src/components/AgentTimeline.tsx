"use client";

import { Bot, ArrowRight } from "lucide-react";
import type { AgentTimelineEvent } from "@/repositories/claimRepo";

interface AgentTimelineProps {
  events: AgentTimelineEvent[];
}

export function AgentTimeline({ events }: AgentTimelineProps) {
  return (
    <section
      aria-labelledby="agent-timeline-heading"
      aria-live="polite"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-center gap-2">
        <Bot className="h-5 w-5 text-amber-700" aria-hidden="true" />
        <h2 id="agent-timeline-heading" className="text-base font-bold text-slate-900">
          Detective Agent Activity Timeline
        </h2>
      </div>

      {events.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">No agent activity recorded yet.</p>
      ) : (
        <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
          {events.map((event) => (
            <li key={event.id} className="relative space-y-1">
              <span
                aria-hidden="true"
                className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-amber-600 ring-2 ring-white"
              />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-slate-900">Step {event.step}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                  {event.toolName}
                </span>
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <span>{event.fromState}</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  <span className="font-semibold text-slate-900">{event.toState}</span>
                </span>
              </div>
              <p className="text-sm text-slate-700">{event.summary}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
