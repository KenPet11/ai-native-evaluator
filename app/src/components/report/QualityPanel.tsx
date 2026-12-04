"use client";

// The quality check's results on a report, for an administrator. A founder
// never sees this: the check runs in the background and its results come back
// only to an administrator (api/judge).

import { QUALITY_RULES } from "@/lib/quality-rules";
import type { QualityResult } from "@/lib/report-session";
import { VERDICT_LABELS } from "@/lib/report";
import type { Scorecard } from "@/lib/verdict";

export type QualityState =
  | { status: "off" }
  | { status: "running" }
  | { status: "failed"; message: string }
  | { status: "done"; result: QualityResult };

export function percent(share: number | null): string {
  return share === null ? "n/a" : `${Math.round(share * 100)}%`;
}

export default function QualityPanel({ state, scorecard }: { state: QualityState; scorecard: Scorecard }) {
  if (state.status === "off") return null;

  return (
    <section
      aria-label="Quality check"
      className="no-print mt-10 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-4 text-sm text-slate-700"
    >
      <h2 className="text-sm font-semibold text-amber-900">Quality check (administrators only)</h2>

      {state.status === "running" && (
        <p className="mt-2 flex items-center gap-2 text-amber-900">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber-600 border-t-transparent" aria-hidden="true" />
          A second model is checking this report. This takes about a minute.
        </p>
      )}

      {state.status === "failed" && <p className="mt-2 text-amber-900">{state.message}</p>}

      {state.status === "done" && <Results result={state.result} scorecard={scorecard} />}
    </section>
  );
}

function Results({ result, scorecard }: { result: QualityResult; scorecard: Scorecard }) {
  const failed = QUALITY_RULES.filter((rule) => result.checks[rule.id] === "fail");
  const differences = scorecard.dimensions
    .flatMap((d) => d.tests)
    .filter((t) => !t.openUntilHiring && result.judgeVerdicts[t.id] && result.judgeVerdicts[t.id] !== t.verdict);
  const agreed = result.agreement === null ? 0 : Math.round(result.agreement * result.compared);

  return (
    <div className="mt-2 space-y-3">
      <p>
        <strong>
          {result.passed} of {result.total} rules passed.
        </strong>{" "}
        It agreed with the evaluator on {agreed} of {result.compared} tests ({percent(result.agreement)}). Checked by {result.model} in{" "}
        {Math.round(result.durationMs / 1000)} seconds.
      </p>

      {failed.length > 0 && (
        <div>
          <h3 className="font-semibold text-slate-800">Rules failed</h3>
          <ul className="mt-1 space-y-1.5">
            {failed.map((rule) => (
              <li key={rule.id}>
                <span className="font-mono text-xs text-slate-500">{rule.id}</span> {rule.text}
                {result.notes[rule.id] && <span className="block text-slate-600">{result.notes[rule.id]}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {differences.length > 0 && (
        <div>
          <h3 className="font-semibold text-slate-800">Where it answered differently</h3>
          <ul className="mt-1 space-y-0.5">
            {differences.map((t) => (
              <li key={t.id}>
                <span className="font-mono text-xs text-slate-500">{t.id}</span> evaluator {VERDICT_LABELS[t.verdict]}, check{" "}
                {VERDICT_LABELS[result.judgeVerdicts[t.id]]}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
