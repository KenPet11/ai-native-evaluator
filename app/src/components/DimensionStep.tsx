"use client";

import { LIMITS, type DimensionAnswers, type FounderRead } from "@/lib/assessment-data";
import { isOpenForVenture, testsFor, type Dimension, type VentureShape } from "@/lib/standard";
import ChoiceGroup from "./ChoiceGroup";
import DocumentUpload from "./DocumentUpload";

interface DimensionStepProps {
  dimension: Dimension;
  shape: VentureShape;
  answers: DimensionAnswers;
  onReadChange: (testId: string, read: FounderRead) => void;
  onRunsTodayChange: (text: string) => void;
  onDocumentTextChange: (text: string) => void;
  fileName: string;
  onFileNameChange: (name: string) => void;
}

const READ_CHOICES: { value: FounderRead; label: string }[] = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "not_sure", label: "Not sure" },
];

/** Enough words to give the evaluator something to quote. */
const DETAILED_ENOUGH = 300;

export default function DimensionStep({
  dimension,
  shape,
  answers,
  onReadChange,
  onRunsTodayChange,
  onDocumentTextChange,
  fileName,
  onFileNameChange,
}: DimensionStepProps) {
  const tests = testsFor(dimension, shape);
  const answered = tests.filter((t) => answers.reads[t.id]).length;
  const runsToday = answers.runsToday;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 lg:gap-8">
      <div className="lg:col-span-3 space-y-5">
        {/* The tests, with the founder's own read of each */}
        <section aria-labelledby="tests-heading" className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
          <div className="flex items-baseline justify-between gap-3 mb-1">
            <h2 id="tests-heading" className="text-base font-semibold text-slate-900">
              The tests
            </h2>
            <span className="text-xs font-medium text-slate-500">
              {answered} of {tests.length} answered
            </span>
          </div>
          <p className="text-sm text-slate-600 mb-4 leading-relaxed">
            Your own read: does each one run today? The evaluator decides from what you write below, and the
            report shows where its answer and yours differ.
          </p>
          {shape.builtWithAgents && dimension.id === "workflow" && (
            <p className="mb-4 text-xs text-indigo-800 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-2 leading-relaxed">
              Built with agents from the start, so there is no old process to measure or retire: W1 and W3 become
              one test, W1+3.
            </p>
          )}
          <ol className="divide-y divide-slate-100">
            {tests.map((test) => {
              const open = isOpenForVenture(test.id, shape);
              return (
                <li key={test.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex gap-3">
                    <span className="mt-0.5 shrink-0 w-11 text-xs font-bold text-blue-700">{test.id}</span>
                    <div className="flex-1 min-w-0 space-y-2">
                      <p className="text-[15px] text-slate-900 leading-snug">
                        {test.text}
                        {test.source === "ai-native-2026" && (
                          <span className="ml-2 align-middle inline-block text-[10px] font-semibold uppercase tracking-wide text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded">
                            AI native 2026
                          </span>
                        )}
                      </p>
                      {open ? (
                        <p className="text-xs text-slate-500">
                          Open until you hire: with a team of one, this stays Unconfirmed.
                        </p>
                      ) : (
                        <ChoiceGroup
                          label={`${test.id}: your read`}
                          size="sm"
                          choices={READ_CHOICES}
                          value={answers.reads[test.id] ?? ""}
                          onChange={(read) => onReadChange(test.id, read)}
                        />
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {/* What runs today */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
          <label htmlFor={`runs-today-${dimension.id}`} className="block text-base font-semibold text-slate-900 mb-1">
            What runs today
          </label>
          <p className="text-sm text-slate-600 mb-3 leading-relaxed">
            Describe what actually runs for these tests: the systems, the records, who does what. A plan or an
            intention counts as No, so say which is which.
          </p>
          <textarea
            id={`runs-today-${dimension.id}`}
            value={runsToday}
            maxLength={LIMITS.runsToday}
            onChange={(e) => onRunsTodayChange(e.target.value)}
            rows={9}
            className="w-full px-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-[15px] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent focus:bg-white resize-y leading-relaxed transition-colors"
            placeholder="Be specific: names of tools, how often, what gets recorded, who approves. If you're not sure, say so."
          />
          {runsToday.length >= DETAILED_ENOUGH ? (
            <p className="mt-2.5 text-xs font-semibold text-emerald-600">Good detail: the evaluator can quote this.</p>
          ) : runsToday.length > 0 ? (
            <p className="mt-2.5 text-xs text-amber-600">
              A little more detail helps: the evaluator answers Yes only where your words show it running.
            </p>
          ) : null}
        </section>

        <DocumentUpload
          summary={answers.documentText}
          onSummaryChange={onDocumentTextChange}
          fileName={fileName}
          onFileNameChange={onFileNameChange}
        />
      </div>

      {/* Questions and where the dimension sits in the course */}
      <aside className="lg:col-span-2">
        <div className="lg:sticky lg:top-32 space-y-4">
          <div className="bg-gradient-to-b from-blue-50 to-indigo-50/50 rounded-2xl border border-blue-100 p-5">
            <h2 className="text-sm font-bold text-blue-900 mb-3">Questions to answer</h2>
            <ul className="space-y-2.5">
              {dimension.questions.map((q) => (
                <li key={q} className="flex gap-2 text-sm text-slate-700 leading-relaxed">
                  <span aria-hidden="true" className="text-blue-500">›</span>
                  <span>{q}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 space-y-1.5">
            <p>
              <span className="font-semibold text-slate-800">On your canvas:</span> {dimension.canvasHeading}
            </p>
            <p>
              <span className="font-semibold text-slate-800">Taught in:</span> {dimension.taughtIn}
            </p>
            <p className="pt-1.5 text-xs text-slate-500 leading-relaxed">
              Meets the standard only when every test is Yes. Judge what runs today, never what is planned.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
