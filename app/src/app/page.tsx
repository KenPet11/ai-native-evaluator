"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getOrCreateSessionId } from "@/lib/assessment-data";

export default function LandingPage() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const router = useRouter();

  useEffect(() => {
    // Generate the anonymous session UUID on first landing-page visit so
    // session_age_ms (used as a Layer 1 engagement signal) actually reflects
    // time-from-first-page-view, not time-from-assess-page-mount.
    getOrCreateSessionId();
    try {
      const authed = localStorage.getItem("authenticated");
      if (authed === "true") {
        const role = localStorage.getItem("userRole");
        router.replace(role === "admin" ? "/admin" : "/assess");
        return;
      }
    } catch { /* localStorage disabled — show login form */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only sign-in check after hydration; this page is prerendered
    setChecking(false);
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessCode: code }),
      });

      const data = await res.json();

      if (data.success) {
        localStorage.setItem("authenticated", "true");
        localStorage.setItem("userRole", data.role || "user");
        localStorage.setItem("accessCode", code);
        router.push(data.role === "admin" ? "/admin" : "/assess");
      } else {
        setError("Invalid access code.");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gradient-to-b from-white via-blue-50/40 to-white">
        <div className="w-8 h-8 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 bg-gradient-to-b from-white via-blue-50/40 to-white">
      <div className="w-full max-w-lg text-center">
        {/* Icon */}
        <div className="mb-6 inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 shadow-lg shadow-blue-200">
          <svg aria-hidden="true"
            className="w-8 h-8 text-white"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3.75 3v11.25A2.25 2.25 0 0 0 6 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0 1 18 16.5h-2.25m-7.5 0h7.5m-7.5 0-1 3m8.5-3 1 3m0 0 .5 1.5m-.5-1.5h-9.5m0 0-.5 1.5m.75-9 3-3 2.148 2.148A12.061 12.061 0 0 1 16.5 7.605"
            />
          </svg>
        </div>

        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-slate-900 mb-3 tracking-tight">
          AI Readiness Diagnostic
        </h1>

        <p className="text-base sm:text-lg text-slate-600 mb-3 leading-relaxed">
          See where your organization really stands on AI — and what to do about it.
        </p>

        <p className="text-sm text-slate-500 mb-4 leading-relaxed">
          Your answers and report are saved in your browser. To write and check the report, they are sent through our server to outside AI and search services.{" "}
          <Link href="/privacy" className="text-blue-600 hover:text-blue-700 font-medium underline underline-offset-2">
            What we keep and who gets what →
          </Link>
        </p>

        <div className="flex flex-wrap justify-center gap-2 mb-10">
          <span className="text-xs font-medium text-blue-700 bg-blue-50 px-3 py-1 rounded-full">
            Readiness scorecard
          </span>
          <span className="text-xs font-medium text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full">
            Gap analysis
          </span>
          <span className="text-xs font-medium text-violet-700 bg-violet-50 px-3 py-1 rounded-full">
            Prioritized recommendations
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 max-w-sm mx-auto">
          <div>
            <label htmlFor="access-code" className="sr-only">Access code</label>
            <input
              id="access-code"
              type="password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Enter access code"
              className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-center text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent shadow-sm"
              autoFocus
            />
            {error && (
              <p className="mt-2 text-sm text-red-600">{error}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !code}
            className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl font-semibold hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md shadow-blue-200 hover:shadow-lg hover:shadow-blue-300"
          >
            {loading ? "Verifying..." : "Begin Assessment →"}
          </button>
        </form>

      </div>
    </div>
  );
}
