"use client";

import { useId, useState } from "react";
import { ThoughtStarter } from "@/lib/assessment-data";

interface ThoughtStartersProps {
  starters: ThoughtStarter[];
}

export default function ThoughtStarters({ starters }: ThoughtStartersProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const baseId = useId();

  return (
    <div className="bg-gradient-to-b from-blue-50 to-indigo-50/50 rounded-2xl border border-blue-100 p-5">
      <div className="flex items-center gap-2 mb-4">
        <div className="w-6 h-6 rounded-lg bg-blue-600 flex items-center justify-center">
          <svg aria-hidden="true" className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
          </svg>
        </div>
        <p className="text-sm font-bold text-blue-900">
          Not sure what to write?
        </p>
      </div>
      <p className="text-xs text-blue-700/70 mb-4 leading-relaxed">
        Click any prompt below for ideas on what to include.
      </p>

      <div className="space-y-2">
        {starters.map((starter, i) => {
          const isExpanded = expandedIndex === i;
          const panelId = `${baseId}-panel-${i}`;

          // A disclosure: the button only toggles; the hint is a sibling
          // panel, so it is not read out as part of the button's name.
          return (
            <div
              key={i}
              className={`rounded-xl transition-all duration-200 ${
                isExpanded
                  ? "bg-white shadow-sm border border-blue-200"
                  : "bg-white/60 hover:bg-white border border-transparent hover:border-blue-100"
              }`}
            >
              <button
                type="button"
                onClick={() => setExpandedIndex(isExpanded ? null : i)}
                aria-expanded={isExpanded}
                aria-controls={panelId}
                className="w-full text-left px-4 py-3 flex items-center justify-between gap-2"
              >
                <span
                  className={`text-sm font-medium leading-snug ${
                    isExpanded ? "text-blue-900" : "text-slate-700"
                  }`}
                >
                  {starter.title}
                </span>
                <svg aria-hidden="true"
                  className={`w-4 h-4 flex-shrink-0 transition-transform duration-200 ${
                    isExpanded ? "rotate-180 text-blue-500" : "text-slate-400"
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={2}
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="m19.5 8.25-7.5 7.5-7.5-7.5"
                  />
                </svg>
              </button>

              <div id={panelId} hidden={!isExpanded} className="px-4 pb-3 space-y-2">
                <p className="text-sm text-slate-600 leading-relaxed">
                  {starter.prompt}
                </p>
                {starter.example && (
                  <div className="px-3 py-2.5 bg-blue-50 rounded-lg border border-blue-100">
                    <p className="text-xs font-semibold text-blue-700 mb-1">
                      Example:
                    </p>
                    <p className="text-xs text-blue-800/80 italic leading-relaxed">
                      {starter.example}
                    </p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
