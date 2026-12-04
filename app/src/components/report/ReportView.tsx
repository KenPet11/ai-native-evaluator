// The report, drawn from its structured data (lib/report.ts). Every verdict
// is shown in words as well as colour.

import {
  DIMENSION_VERDICT_LABELS,
  READ_LABELS,
  VERDICT_LABELS,
  testText,
  type EvaluationReport,
} from "@/lib/report";
import { chapterLabel, getDimension } from "@/lib/standard";
import { readDiffers, type DimensionVerdict, type ScoredDimension, type ScoredTest, type TestVerdict } from "@/lib/verdict";

const TEST_BADGE: Record<TestVerdict, string> = {
  yes: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  no: "bg-rose-50 text-rose-800 ring-rose-200",
  unconfirmed: "bg-amber-50 text-amber-800 ring-amber-200",
};

const DIMENSION_BADGE: Record<DimensionVerdict, string> = {
  meets: "bg-emerald-600 text-white",
  falls_short: "bg-rose-600 text-white",
  unconfirmed: "bg-amber-500 text-white",
};

const PIP: Record<TestVerdict, string> = {
  yes: "bg-emerald-500",
  no: "bg-rose-500",
  unconfirmed: "bg-amber-400",
};

function TestBadge({ verdict }: { verdict: TestVerdict }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${TEST_BADGE[verdict]}`}>
      {VERDICT_LABELS[verdict]}
    </span>
  );
}

function DimensionBadge({ verdict }: { verdict: DimensionVerdict }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${DIMENSION_BADGE[verdict]}`}>
      {DIMENSION_VERDICT_LABELS[verdict]}
    </span>
  );
}

function Scorecard({ report }: { report: EvaluationReport }) {
  const { scorecard } = report;
  return (
    <section aria-labelledby="scorecard" className="print-keep-together rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
        <h2 id="scorecard" className="text-lg font-bold text-slate-900">
          Scorecard
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {scorecard.aiNative
            ? "Every dimension meets the standard: the venture is AI native."
            : `${scorecard.testsMet} of ${scorecard.testsTotal} tests met. A venture is AI native when all six dimensions meet the standard.`}
        </p>
      </div>
      <ul className="divide-y divide-slate-100">
        {scorecard.dimensions.map((d) => {
          const dimension = getDimension(d.id);
          return (
            <li key={d.id}>
              <a
                href={`#dimension-${d.id}`}
                className="flex flex-col gap-2 px-5 py-3 hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">{dimension.name}</span>
                  <span className="block text-xs text-slate-500">{dimension.canvasHeading} on the venture canvas</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="flex gap-1" aria-hidden="true">
                    {d.tests.map((t) => (
                      <span key={t.id} className={`h-2.5 w-2.5 rounded-full ${PIP[t.verdict]}`} />
                    ))}
                  </span>
                  <span className="w-20 text-right text-xs font-medium text-slate-600">
                    {d.testsMet} of {d.testsTotal} met
                  </span>
                  <DimensionBadge verdict={d.verdict} />
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TestItem({ test }: { test: ScoredTest }) {
  return (
    <li className="print-keep-together py-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 w-12 shrink-0 font-mono text-xs font-semibold text-slate-500">{test.id}</span>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-start gap-2">
            <TestBadge verdict={test.verdict} />
            <p className="min-w-0 flex-1 text-sm font-medium text-slate-900">{testText(test.id)}</p>
          </div>
          {test.quote && (
            <blockquote className="border-l-2 border-slate-300 pl-3 text-sm italic text-slate-700">
              <span className="sr-only">You wrote: </span>&ldquo;{test.quote}&rdquo;
            </blockquote>
          )}
          {test.evidence && <p className="text-sm text-slate-600">{test.evidence}</p>}
          {test.founderRead && readDiffers(test.founderRead, test.verdict) && (
            <p className="text-xs font-medium text-slate-500">Your own read was {READ_LABELS[test.founderRead]}.</p>
          )}
          {test.question && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span className="font-semibold">To settle it: </span>
              {test.question}
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

function DimensionSection({ dimension: d, note }: { dimension: ScoredDimension; note: string | undefined }) {
  const dimension = getDimension(d.id);
  return (
    <section id={`dimension-${d.id}`} aria-labelledby={`dimension-${d.id}-heading`} className="scroll-mt-20">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <h2 id={`dimension-${d.id}-heading`} className="text-lg font-bold text-slate-900">
          {dimension.name}
        </h2>
        <DimensionBadge verdict={d.verdict} />
      </div>
      {note && <p className="mt-3 text-[15px] leading-relaxed text-slate-700">{note}</p>}
      <ul className="divide-y divide-slate-100">
        {d.tests.map((t) => (
          <TestItem key={t.id} test={t} />
        ))}
      </ul>
    </section>
  );
}

export default function ReportView({ report, generatedAt }: { report: EvaluationReport; generatedAt: string | null }) {
  const date = generatedAt
    ? new Date(generatedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
    : null;
  return (
    <article className="space-y-10">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">AI native evaluation</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{report.venture.name}</h1>
        {report.venture.oneLine && <p className="mt-1 text-slate-600">{report.venture.oneLine}</p>}
        {date && <p className="mt-2 text-xs text-slate-500">Written {date}</p>}
      </header>

      {report.wordsCutShort && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          The report&apos;s summary, notes and next moves could not be written this time. The scorecard and every
          test&apos;s answer below are complete. Generate the report again for the rest.
        </p>
      )}

      {report.summary && <p className="text-base leading-relaxed text-slate-800 sm:text-lg">{report.summary}</p>}

      <Scorecard report={report} />

      {report.nextMoves.length > 0 && (
        <section aria-labelledby="next-moves" className="print-keep-together">
          <h2 id="next-moves" className="text-lg font-bold text-slate-900">
            Next moves
          </h2>
          <ol className="mt-4 space-y-3">
            {report.nextMoves.map((move, i) => (
              <li key={move.testId} className="flex gap-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 sm:p-5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                  {i + 1}
                </span>
                <div className="min-w-0 space-y-1.5">
                  <h3 className="font-semibold text-slate-900">{move.title}</h3>
                  <p className="text-sm leading-relaxed text-slate-700">{move.action}</p>
                  <p className="text-xs text-slate-500">
                    For {move.testId}: {testText(move.testId)} · {chapterLabel(move.chapter)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {report.scorecard.dimensions.map((d) => (
        <DimensionSection key={d.id} dimension={d} note={report.notes[d.id]} />
      ))}

      {report.sources.length > 0 && (
        <section aria-labelledby="sources">
          <h2 id="sources" className="text-sm font-semibold text-slate-900">
            Sources for the market context
          </h2>
          <ul className="mt-2 space-y-1">
            {report.sources.map((s) => (
              <li key={s.url} className="text-sm">
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline underline-offset-2">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="border-t border-slate-200 pt-6 text-xs leading-relaxed text-slate-500">
        Judged against the course&apos;s standard: six dimensions and their yes/no tests. Yes means your words show it
        running today; No means it is a plan or does not happen; Unconfirmed means nothing you gave answers it. A
        dimension meets the standard only when every one of its tests is Yes.
      </footer>
    </article>
  );
}
