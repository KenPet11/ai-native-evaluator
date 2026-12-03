"use client";

import Link from "next/link";

interface WelcomeOverlayProps {
  onStart: () => void;
  /** How many steps the form has, review included. */
  stepCount: number;
}

export default function WelcomeOverlay({ onStart, stepCount }: WelcomeOverlayProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm px-4">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="px-5 sm:px-8 pt-6 sm:pt-8 pb-5 sm:pb-6 bg-gradient-to-br from-blue-600 to-indigo-700 text-white">
          <h2 className="text-xl sm:text-2xl font-bold mb-2">
            Welcome to the AI Readiness Diagnostic
          </h2>
          <p className="text-blue-100 leading-relaxed text-sm">
            This assessment takes about 20–30 minutes. Your progress saves
            automatically, so you can come back anytime.
          </p>
        </div>

        {/* How it works */}
        <div className="px-5 sm:px-8 py-5 sm:py-6 space-y-4 sm:space-y-5">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            How it works
          </p>

          <div className="flex gap-4">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0 font-bold text-sm">
              1
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                You share what you know
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed mt-0.5">
                Walk through {stepCount} steps covering your organization&apos;s AI strategy,
                people, technology, and operating environment, ending with a review.
                Upload documents if you have them — but you don&apos;t need to.
              </p>
            </div>
          </div>

          <div className="flex gap-4">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0 font-bold text-sm">
              2
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                The assessment analyzes your situation
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed mt-0.5">
                Your inputs are evaluated across six dimensions of AI readiness,
                combined with research on your sector and competitive landscape
                to understand the full picture.
              </p>
            </div>
          </div>

          <div className="flex gap-4">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0 font-bold text-sm">
              3
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                You get a tailored diagnostic report
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed mt-0.5">
                A comprehensive report with a readiness scorecard, gap analysis,
                and prioritized recommendations — written for your specific
                organization, not generic advice.
              </p>
            </div>
          </div>
        </div>

        {/* Privacy note */}
        <div className="mx-5 sm:mx-8 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl mb-3">
          <div className="flex items-start gap-2.5">
            <svg aria-hidden="true" className="w-4 h-4 text-slate-500 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
            </svg>
            <p className="text-xs text-slate-600 leading-relaxed">
              <span className="font-semibold text-slate-700">Privacy:</span>{" "}
              your answers and report are saved in your browser. To write and check the report, they are sent through our server to outside AI and search services.{" "}
              <Link href="/privacy" target="_blank" className="text-blue-600 hover:text-blue-700 font-medium underline underline-offset-2">
                Privacy details
              </Link>
            </p>
          </div>
        </div>

        {/* Tip */}
        <div className="mx-5 sm:mx-8 px-4 py-3 bg-amber-50 border border-amber-100 rounded-xl mb-5 sm:mb-6">
          <p className="text-xs text-amber-800 leading-relaxed">
            <span className="font-semibold">A note on honesty:</span>{" "}
            This works best when you share what&apos;s actually happening, not
            what you wish were happening. If you don&apos;t know something, say so — gaps
            in your knowledge are valuable signals, not failures.
          </p>
        </div>

        {/* CTA */}
        <div className="px-5 sm:px-8 pb-6 sm:pb-8">
          <button
            onClick={onStart}
            className="w-full py-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl font-semibold hover:from-blue-700 hover:to-indigo-700 transition-all shadow-md shadow-blue-200 hover:shadow-lg"
          >
            Get started →
          </button>
        </div>
      </div>
    </div>
  );
}
