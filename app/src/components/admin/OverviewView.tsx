"use client";

// The overview: what the saved reports show, from their codes and counts.

import { useEffect, useState } from "react";
import { percent } from "@/components/report/QualityPanel";
import type { Metrics } from "@/lib/metrics";
import { DIMENSION_VERDICT_LABELS, testText } from "@/lib/report";
import { DIMENSIONS } from "@/lib/standard";
import { adminFetch } from "./admin-fetch";

interface MetricsResponse {
  database: boolean;
  periodDays?: number;
  truncated?: boolean;
  metrics?: Metrics;
  events?: Record<string, number>;
}

const card = "bg-white rounded-xl border border-slate-200 p-6 shadow-sm";
const th = "text-left py-2 px-3 font-semibold text-slate-700";
const td = "py-2 px-3 text-slate-700";

export default function OverviewView() {
  const [data, setData] = useState<MetricsResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminFetch<MetricsResponse>("/api/admin/metrics")
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the overview."));
  }, []);

  if (error) return <div className={`${card} text-red-600`}>Could not load the overview: {error}</div>;
  if (!data) return <div className={`${card} text-slate-500`}>Loading the overview...</div>;
  if (!data.database || !data.metrics) {
    return (
      <div className={`${card} text-slate-600`}>
        No database is set up, so no reports are recorded. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see the README) to see the
        overview.
      </div>
    );
  }

  const m = data.metrics;
  const stats: [string, string, string?][] = [
    ["Reports", String(m.reports), m.adminReports ? `${m.adminReports} by administrators` : undefined],
    ["AI native", String(m.aiNative)],
    ["Tests met", percent(m.testsMetShare), "of all tests asked"],
    ["Median time", m.medianDurationMs === null ? "n/a" : `${Math.round(m.medianDurationMs / 1000)} s`, "to write a report"],
    ["Answers not matched", String(m.quotesNotFound), "Yes answers whose quote was not in the founder's words"],
    ["Words cut short", String(m.wordsCutShort), "reports with a scorecard but no words"],
  ];

  return (
    <div className="space-y-6">
      <div className={card}>
        <h2 className="text-lg font-semibold text-slate-900">Overview</h2>
        <p className="text-sm text-slate-500">
          The last {data.periodDays} days of reports, from the codes and counts each one saves. No founder&apos;s words are kept.
          {data.truncated && " Only the most recent records are counted."}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {stats.map(([label, value, hint]) => (
            <div key={label} className="rounded-lg bg-slate-50 px-4 py-3">
              <dt className="text-xs font-medium text-slate-500">{label}</dt>
              <dd className="text-2xl font-bold text-slate-900">{value}</dd>
              {hint && <dd className="text-xs text-slate-500">{hint}</dd>}
            </div>
          ))}
        </dl>
      </div>

      <div className={card}>
        <h2 className="text-lg font-semibold text-slate-900">Quality check</h2>
        <p className="text-sm text-slate-500">
          {m.quality.checked} of {m.reports} reports checked. Rules passed: {percent(m.quality.passShare)}. Agreement with the
          evaluator&apos;s verdicts: {percent(m.quality.meanAgreement)}.
        </p>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className={th}>Rule</th>
              <th className={`${th} text-right`}>Passed</th>
              <th className={`${th} text-right`}>Failed</th>
            </tr>
          </thead>
          <tbody>
            {m.quality.rules.map((r) => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className={td}>
                  <span className="font-mono text-xs text-slate-500">{r.id}</span> {r.text}
                </td>
                <td className={`${td} text-right`}>{r.pass}</td>
                <td className={`${td} text-right`}>{r.fail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={card}>
        <h2 className="text-lg font-semibold text-slate-900">Dimensions</h2>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className={th}>Dimension</th>
              {(["meets", "falls_short", "unconfirmed"] as const).map((v) => (
                <th key={v} className={`${th} text-right`}>
                  {DIMENSION_VERDICT_LABELS[v]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DIMENSIONS.map((d) => (
              <tr key={d.id} className="border-b border-slate-100">
                <td className={td}>{d.name}</td>
                <td className={`${td} text-right`}>{m.dimensions[d.id].meets}</td>
                <td className={`${td} text-right`}>{m.dimensions[d.id].falls_short}</td>
                <td className={`${td} text-right`}>{m.dimensions[d.id].unconfirmed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {m.tests.length > 0 && (
        <div className={card}>
          <h2 className="text-lg font-semibold text-slate-900">Tests</h2>
          <p className="text-sm text-slate-500">
            How each test was answered, how often the founder&apos;s own read differed, and how often the quality check reached the same
            verdict.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className={th}>Test</th>
                  <th className={`${th} text-right`}>Yes</th>
                  <th className={`${th} text-right`}>No</th>
                  <th className={`${th} text-right`}>Unconfirmed</th>
                  <th className={`${th} text-right`}>Read differs</th>
                  <th className={`${th} text-right`}>Check agreed</th>
                </tr>
              </thead>
              <tbody>
                {m.tests.map((t) => (
                  <tr key={t.id} className="border-b border-slate-100">
                    <td className={td}>
                      <span className="font-mono text-xs text-slate-500">{t.id}</span> {testText(t.id)}
                    </td>
                    <td className={`${td} text-right`}>{t.yes}</td>
                    <td className={`${td} text-right`}>{t.no}</td>
                    <td className={`${td} text-right`}>{t.unconfirmed}</td>
                    <td className={`${td} text-right`}>{t.readDiffers}</td>
                    <td className={`${td} text-right whitespace-nowrap`}>{t.judged ? `${t.judgeAgreed} of ${t.judged}` : "n/a"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data.events && Object.keys(data.events).length > 0 && (
        <div className={card}>
          <h2 className="text-lg font-semibold text-slate-900">Usage events</h2>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {Object.entries(data.events)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([type, count]) => (
                  <tr key={type} className="border-b border-slate-100">
                    <td className={`${td} font-mono text-xs`}>{type}</td>
                    <td className={`${td} text-right`}>{count}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
