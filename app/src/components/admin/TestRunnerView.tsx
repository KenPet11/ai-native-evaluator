"use client";

// The test runner: evaluate the fictional ventures in lib/test-cases with the
// same code a founder's report runs, and see whether each dimension got the
// verdict the case expects. Every run is a paid call on the server's keys.

import { useEffect, useState } from "react";
import QualityPanel, { percent } from "@/components/report/QualityPanel";
import ReportView from "@/components/report/ReportView";
import { formatUsd } from "@/lib/costs";
import type { TestRunRow } from "@/lib/evaluation-record";
import { DIMENSION_VERDICT_LABELS, type EvaluationReport } from "@/lib/report";
import type { QualityResult } from "@/lib/report-session";
import { DIMENSIONS } from "@/lib/standard";
import { TEST_CASES, type ExpectedComparison, type TestCase } from "@/lib/test-cases";
import { adminFetch } from "./admin-fetch";

interface RunResponse {
  id: string | null;
  saved: boolean;
  row: TestRunRow;
  report: EvaluationReport | null;
  comparison: ExpectedComparison | null;
  quality: QualityResult | null;
  costs: { evaluation: number | null; qualityCheck: number | null };
}

type RunState = { caseId: string; status: "running" } | { caseId: string; status: "done"; result: RunResponse } | { caseId: string; status: "failed"; message: string };

interface RecentRun {
  id: string;
  case_name: string;
  status: "success" | "error";
  error: string | null;
  expected_matched: number | null;
  expected_total: number | null;
  tests_met: number | null;
  tests_total: number | null;
  quality_passed: number | null;
  quality_total: number | null;
  agreement: number | null;
  total_duration_ms: number;
  created_at: string;
}

const card = "bg-white rounded-xl border border-slate-200 p-6 shadow-sm";
const th = "text-left py-2 px-3 font-semibold text-slate-700";
const td = "py-2 px-3 text-slate-700 align-top";
const smallButton =
  "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

export default function TestRunnerView() {
  const [withQualityCheck, setWithQualityCheck] = useState(true);
  const [runs, setRuns] = useState<RunState[]>([]);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<RecentRun[] | null>(null);
  const [recentError, setRecentError] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  function loadRecent() {
    adminFetch<{ runs: RecentRun[] }>("/api/admin/test-runs")
      .then((d) => setRecent(d.runs))
      .catch((err: unknown) => setRecentError(err instanceof Error ? err.message : "Could not load the recent runs."));
  }
  useEffect(loadRecent, []);

  async function runCases(cases: TestCase[]) {
    setBusy(true);
    const batchId = cases.length > 1 ? crypto.randomUUID() : null;
    // One at a time: each run is a request of its own, with its own time limit.
    for (const testCase of cases) {
      setRuns((prev) => [{ caseId: testCase.id, status: "running" }, ...prev]);
      const settle = (next: RunState) => setRuns((prev) => prev.map((r) => (r.caseId === testCase.id && r.status === "running" ? next : r)));
      try {
        const result = await adminFetch<RunResponse>("/api/admin/test-runner", {
          method: "POST",
          body: JSON.stringify({ caseId: testCase.id, withQualityCheck, batchId }),
        });
        settle({ caseId: testCase.id, status: "done", result });
      } catch (err) {
        settle({ caseId: testCase.id, status: "failed", message: err instanceof Error ? err.message : "The run failed." });
      }
    }
    setBusy(false);
    loadRecent();
  }

  return (
    <div className="space-y-6">
      <div className={card}>
        <h2 className="text-lg font-semibold text-slate-900">Test runner</h2>
        <p className="mt-1 text-sm text-slate-500">
          Runs the fictional ventures through the same evaluation a founder&apos;s report gets, and compares each dimension&apos;s verdict
          with the one the case expects. Each run is a paid call on this server&apos;s keys; its cost is shown with its result.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={withQualityCheck} onChange={(e) => setWithQualityCheck(e.target.checked)} disabled={busy} />
            With the quality check
          </label>
          <button
            onClick={() => runCases(TEST_CASES)}
            disabled={busy}
            className={`${smallButton} bg-blue-600 text-white hover:bg-blue-700`}
          >
            Run all {TEST_CASES.length}
          </button>
        </div>

        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className={th}>Case</th>
              <th className={th}>Expected</th>
              <th className="py-2 px-3" />
            </tr>
          </thead>
          <tbody>
            {TEST_CASES.map((c) => (
              <tr key={c.id} className="border-b border-slate-100">
                <td className={td}>
                  <p className="font-medium text-slate-900">{c.name}</p>
                  <p className="text-xs text-slate-500">{c.checks}</p>
                </td>
                <td className={`${td} text-xs text-slate-600`}>
                  {DIMENSIONS.map((d) => (
                    <span key={d.id} className="mr-2 inline-block whitespace-nowrap">
                      {d.name.split(" ")[0]}: {DIMENSION_VERDICT_LABELS[c.expected[d.id]]}
                    </span>
                  ))}
                </td>
                <td className={`${td} text-right`}>
                  <button
                    onClick={() => runCases([c])}
                    disabled={busy}
                    className={`${smallButton} border border-slate-200 text-slate-700 hover:bg-slate-50`}
                    aria-label={`Run ${c.name}`}
                  >
                    Run
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {runs.length > 0 && (
        <div className={card}>
          <h2 className="text-lg font-semibold text-slate-900">This session&apos;s runs</h2>
          <ul className="mt-3 space-y-4">
            {runs.map((run, i) => {
              const testCase = TEST_CASES.find((c) => c.id === run.caseId)!;
              const key = `${run.caseId}-${runs.length - i}`;
              return (
                <li key={key} className="rounded-lg border border-slate-200 p-4">
                  <p className="font-medium text-slate-900">{testCase.name}</p>
                  {run.status === "running" && <p className="text-sm text-slate-500">Running. This takes one to three minutes.</p>}
                  {run.status === "failed" && <p className="text-sm text-red-600">{run.message}</p>}
                  {run.status === "done" && (
                    <RunResult result={run.result} testCase={testCase} open={open === key} onToggle={() => setOpen(open === key ? null : key)} />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className={card}>
        <h2 className="text-lg font-semibold text-slate-900">Recent runs</h2>
        {recentError && <p className="mt-2 text-sm text-red-600">Could not load the recent runs: {recentError}</p>}
        {recent && recent.length === 0 && <p className="mt-2 text-sm text-slate-500">No test runs recorded yet.</p>}
        {recent && recent.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className={th}>When</th>
                  <th className={th}>Case</th>
                  <th className={th}>As expected</th>
                  <th className={th}>Tests met</th>
                  <th className={th}>Rules passed</th>
                  <th className={th}>Agreement</th>
                  <th className={th}>Time</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100">
                    <td className={`${td} whitespace-nowrap`}>{new Date(r.created_at).toLocaleString()}</td>
                    <td className={td}>
                      {r.case_name}
                      {r.status === "error" && <span className="block text-xs text-red-600">{r.error}</span>}
                    </td>
                    <td className={td}>{r.expected_matched === null ? "n/a" : `${r.expected_matched} of ${r.expected_total}`}</td>
                    <td className={td}>{r.tests_met === null ? "n/a" : `${r.tests_met} of ${r.tests_total}`}</td>
                    <td className={td}>{r.quality_passed === null ? "n/a" : `${r.quality_passed} of ${r.quality_total}`}</td>
                    <td className={td}>{percent(r.agreement)}</td>
                    <td className={td}>{Math.round(r.total_duration_ms / 1000)} s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function RunResult({ result, testCase, open, onToggle }: { result: RunResponse; testCase: TestCase; open: boolean; onToggle: () => void }) {
  const { row, comparison, report, quality, costs } = result;
  return (
    <div className="mt-2 space-y-2 text-sm text-slate-700">
      {row.error && <p className="text-red-600">{row.error}</p>}
      {comparison && (
        <p>
          <strong>
            {comparison.matched} of {comparison.total} dimensions as expected
          </strong>
          {comparison.aiNativeMatched ? "" : `; AI native was expected to be ${testCase.expectedAiNative ? "yes" : "no"}`}.{" "}
          {row.tests_met} of {row.tests_total} tests met; {row.quotes_not_found} answers not matched to the founder&apos;s words.
        </p>
      )}
      {comparison && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {DIMENSIONS.map((d) => {
            const c = comparison.byDimension[d.id];
            return (
              <li key={d.id} className={c.matched ? "text-emerald-700" : "text-red-700"}>
                {c.matched ? "✓" : "✗"} {d.name}: {DIMENSION_VERDICT_LABELS[c.actual]}
                {!c.matched && ` (expected ${DIMENSION_VERDICT_LABELS[c.expected]})`}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-slate-500">
        Evaluation {row.report_duration_ms === null ? "n/a" : `${Math.round(row.report_duration_ms / 1000)} s`}, about {formatUsd(costs.evaluation)}
        {row.with_quality_check &&
          `; quality check ${row.judge_duration_ms === null ? "n/a" : `${Math.round(row.judge_duration_ms / 1000)} s`}, about ${formatUsd(costs.qualityCheck)}`}
        . {result.saved ? "Recorded." : "Not recorded: no database, or run recording is off."}
      </p>
      {report && (
        <button onClick={onToggle} className="text-xs font-medium text-blue-600 hover:text-blue-800">
          {open ? "Hide the report" : "Show the report"}
        </button>
      )}
      {open && report && (
        <div className="rounded-lg border border-slate-200 p-4">
          <ReportView report={report} generatedAt={null} />
          {quality && <QualityPanel state={{ status: "done", result: quality }} scorecard={report.scorecard} />}
        </div>
      )}
    </div>
  );
}
