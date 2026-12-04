// The page for an address that does not exist. The app's own, because the one
// Next.js supplies is styled with style attributes, which the page policy
// (src/lib/csp.ts) refuses.

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found — AI native evaluator",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 py-16 bg-gradient-to-b from-white via-blue-50/40 to-white">
      <div className="w-full max-w-lg text-center">
        <p className="text-sm font-semibold tracking-wider uppercase text-blue-600 mb-3">404</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3 tracking-tight">There is no page here</h1>
        <p className="text-base text-slate-600 mb-8 leading-relaxed">
          The address may be mistyped, or the page may have moved. Your answers and report are still in your browser.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors"
        >
          Go to the start
        </Link>
      </div>
    </div>
  );
}
