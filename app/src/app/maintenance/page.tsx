// The parked-site notice. Every page route rewrites here while
// MAINTENANCE_MODE is on: see src/proxy.ts.
//
// Deliberately a server component with no client JS, no data fetching, and no
// imports from lib/: it has to render correctly even mid-rework, when the rest
// of the app may not be in a working state.

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Back soon — AI Readiness Diagnostic",
  description: "The AI Readiness Diagnostic is temporarily offline for improvements.",
  robots: { index: false, follow: false },
};

export default function MaintenancePage() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 py-16 bg-gradient-to-b from-white via-blue-50/40 to-white">
      <div className="w-full max-w-lg text-center">
        {/* Icon — wrench, echoing the landing page's gradient tile */}
        <div className="mb-6 inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 shadow-lg shadow-blue-200">
          <svg
            aria-hidden="true"
            className="w-8 h-8 text-white"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M11.42 15.17 17.25 21A2.652 2.652 0 0 0 21 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 1 1-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 0 0 4.486-6.336l-3.276 3.277a3.004 3.004 0 0 1-2.25-2.25l3.276-3.276a4.5 4.5 0 0 0-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437 1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008Z"
            />
          </svg>
        </div>

        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-slate-900 mb-3 tracking-tight">
          Back soon
        </h1>

        <p className="text-base sm:text-lg text-slate-600 mb-8 leading-relaxed">
          This app is offline for now. Answers saved in your browser are still
          there when it comes back.
        </p>
      </div>
    </div>
  );
}
