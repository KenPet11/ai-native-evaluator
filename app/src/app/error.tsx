"use client";

// Shown in place of a page that failed while rendering. The app's own, because
// the one Next.js supplies is styled with style attributes, which the page
// policy (src/lib/csp.ts) refuses. None of the error's text is shown: it could
// quote what the founder typed. Sentry, when it is on, gets the error as
// src/lib/sentry-scrub.ts allows.

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 py-16 bg-gradient-to-b from-white via-blue-50/40 to-white">
      <div className="w-full max-w-lg text-center" role="alert">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3 tracking-tight">Something went wrong on this page</h1>
        <p className="text-base text-slate-600 mb-8 leading-relaxed">
          Your answers and report are still in your browser. Try again, and if it keeps happening, reload the page.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
