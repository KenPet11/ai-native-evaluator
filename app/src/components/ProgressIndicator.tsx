"use client";

interface ProgressIndicatorProps {
  currentStep: number;
  totalSteps: number;
  /** One short label per step, shown above the bar on wide screens. */
  labels: string[];
  onNavigate?: (step: number) => void;
}

export default function ProgressIndicator({
  currentStep,
  totalSteps,
  labels,
  onNavigate,
}: ProgressIndicatorProps) {
  const completedCount = currentStep - 1;
  const percent = Math.round((completedCount / totalSteps) * 100);

  return (
    <div className="w-full">
      {/* Progress bar: the only progress shown on smaller screens */}
      <div
        role="progressbar"
        aria-label="Progress through the form"
        aria-valuemin={1}
        aria-valuemax={totalSteps}
        aria-valuenow={currentStep}
        aria-valuetext={`Step ${currentStep} of ${totalSteps}`}
        className="relative h-1 bg-white/20 rounded-full overflow-hidden"
      >
        <div
          className="absolute inset-y-0 left-0 bg-white rounded-full transition-all duration-500 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>

      {/* Section labels — desktop only, clickable */}
      <div className="hidden lg:flex items-center mt-2">
        {labels.map((label, i) => {
          const step = i + 1;
          const isCompleted = step < currentStep;
          const isCurrent = step === currentStep;

          return (
            <button
              key={step}
              type="button"
              disabled={!onNavigate}
              onClick={() => onNavigate?.(step)}
              aria-label={`Step ${step} of ${totalSteps}: ${label}`}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex-1 text-center transition-all ${
                onNavigate
                  ? "cursor-pointer hover:text-white"
                  : "cursor-default"
              }`}
            >
              <span
                className={`text-[9px] font-semibold tracking-wider uppercase transition-all ${
                  isCurrent
                    ? "text-white"
                    : isCompleted
                      ? "text-blue-200"
                      : "text-blue-300/60"
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
