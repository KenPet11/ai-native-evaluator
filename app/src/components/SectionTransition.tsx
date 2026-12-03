"use client";

interface SectionTransitionProps {
  partNumber: number;
  totalParts: number;
  title: string;
  description: string;
  timeEstimate: string;
  onContinue: () => void;
  onBack: () => void;
}

export default function SectionTransition({
  partNumber,
  totalParts,
  title,
  description,
  timeEstimate,
  onContinue,
  onBack,
}: SectionTransitionProps) {
  return (
    <div className="flex-1 flex items-center justify-center px-4">
      <div className="w-full max-w-md text-center space-y-6">
        <p className="text-xs font-bold text-blue-600 uppercase tracking-widest">
          Part {partNumber} of {totalParts}
        </p>

        <div>
          <h2 className="text-2xl font-bold text-slate-900 mb-3 tracking-tight">
            {title}
          </h2>
          <p className="text-slate-600 leading-relaxed">{description}</p>
        </div>

        <p className="text-xs text-slate-400">{timeEstimate}</p>

        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={onBack}
            className="px-5 py-2.5 text-sm font-medium text-slate-500 hover:text-slate-800 transition-colors"
          >
            ← Go back
          </button>
          <button
            onClick={onContinue}
            className="px-5 py-2.5 sm:px-8 sm:py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl font-semibold hover:from-blue-700 hover:to-indigo-700 transition-all shadow-md shadow-blue-200"
          >
            Continue →
          </button>
        </div>
      </div>
    </div>
  );
}
