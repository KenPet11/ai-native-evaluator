"use client";

import { ventureShape, type Answers } from "@/lib/assessment-data";
import { DIMENSIONS, isOpenForVenture, testsFor } from "@/lib/standard";

interface ReviewStepProps {
  data: Answers;
  /** Go back to a step to edit it (1 is the venture). */
  onJumpToStep: (step: number) => void;
}

const STAGE_LABELS: Record<string, string> = { idea: "Idea", building: "Building", selling: "Selling" };
const TEAM_LABELS: Record<string, string> = { "1": "Just me", "2-5": "2 to 5", "6-20": "6 to 20", "21+": "More than 20" };

function words(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export default function ReviewStep({ data, onJumpToStep }: ReviewStepProps) {
  const { venture } = data;
  const shape = ventureShape(venture);

  return (
    <div className="space-y-4">
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">{venture.name || "Your venture"}</h2>
            {venture.oneLine && <p className="mt-1 text-sm text-slate-600">{venture.oneLine}</p>}
            <p className="mt-2 text-xs text-slate-500">
              {[
                venture.serves && `Serves ${venture.serves}`,
                STAGE_LABELS[venture.stage],
                TEAM_LABELS[venture.teamSize] && `Team: ${TEAM_LABELS[venture.teamSize]}`,
                venture.builtWithAgents === "yes" && "Built with agents from the start",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <button onClick={() => onJumpToStep(1)} aria-label="Edit the venture" className="shrink-0 text-sm font-medium text-blue-600 hover:text-blue-800">
            Edit
          </button>
        </div>
        {!venture.name.trim() && (
          <p className="mt-3 text-xs text-red-600">Add the venture&apos;s name before you generate the report.</p>
        )}
      </section>

      {DIMENSIONS.map((dimension, i) => {
        const answers = data.dimensions[dimension.id];
        const tests = testsFor(dimension, shape).filter((t) => !isOpenForVenture(t.id, shape));
        const count = (read: string) => tests.filter((t) => answers.reads[t.id] === read).length;
        const unanswered = tests.filter((t) => !answers.reads[t.id]).length;
        const written = words(answers.runsToday);
        const nothing = written === 0 && !answers.documentText;
        return (
          <section key={dimension.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">{dimension.name}</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Your read: {count("yes")} yes, {count("no")} no, {count("not_sure")} not sure
                  {unanswered > 0 && `, ${unanswered} not answered`} · {written} words
                  {answers.documentText && " · a file"}
                </p>
                {nothing && (
                  <p className="mt-2 text-xs text-amber-700">
                    Nothing written here, so every test will come back Unconfirmed.
                  </p>
                )}
              </div>
              <button
                onClick={() => onJumpToStep(i + 2)}
                aria-label={`Edit ${dimension.name}`}
                className="shrink-0 text-sm font-medium text-blue-600 hover:text-blue-800"
              >
                Edit
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
