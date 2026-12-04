"use client";

// The report page. A run starts only when asked for (lib/report-session.ts);
// otherwise the page shows the report saved in this browser.

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QualityPanel, { type QualityState } from "@/components/report/QualityPanel";
import ReportView from "@/components/report/ReportView";
import { ASSESS_STAGES, TYPICAL_RUN_MINUTES, parseSseChunk, type AssessStage } from "@/lib/assess-stream";
import { clearProgress, emptyAnswers, getOrCreateSessionId, loadAnswers, saveAnswers, type Answers } from "@/lib/assessment-data";
import { emitClientEvent } from "@/lib/client-events";
import { parseReport, reportToMarkdown, type EvaluationReport } from "@/lib/report";
import {
  clearSavedReport,
  consumeGenerationRequest,
  decideReportEntry,
  fingerprintAnswers,
  loadQualityResult,
  loadSavedReport,
  qualityResultSchema,
  saveQualityResult,
  saveReport,
  type ReportEntry,
} from "@/lib/report-session";
import { SIGN_IN_EXPIRED_MESSAGE, signOut } from "@/lib/sign-in";

type Phase = "loading" | "ask" | "running" | "complete" | "error" | "signedOut";

const STAGE_LABELS: Record<AssessStage, string> = {
  scoring: "Answering the tests from your words",
  research: "Searching your market and the course Companion",
  writing: "Writing your report",
};

export default function ReportPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [stage, setStage] = useState<AssessStage>("scoring");
  const [ventureName, setVentureName] = useState("");
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [answersChanged, setAnswersChanged] = useState(false);
  const [error, setError] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [quality, setQuality] = useState<QualityState>({ status: "off" });
  // Decided once per page load: reading the "generate" request clears it, and
  // React runs effects twice in development.
  const entryRef = useRef<ReportEntry | null>(null);
  // The run in progress, so leaving the page stops it.
  const runAbortRef = useRef<AbortController | null>(null);

  /**
   * The quality check, in the background once the report's row is saved. Not
   * tied to leaving the page: moving to another page of the app lets it
   * finish. Only an administrator is shown its results.
   */
  async function startQualityCheck(answers: Answers, checked: EvaluationReport, evaluationId: string) {
    const admin = localStorage.getItem("userRole") === "admin";
    const startedAt = Date.now();
    emitClientEvent("judge_triggered");
    if (admin) setQuality({ status: "running" });
    try {
      const res = await fetch("/api/judge", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-access-code": localStorage.getItem("accessCode") || "",
          "x-session-id": getOrCreateSessionId(),
        },
        body: JSON.stringify({ evaluationId, answers, report: checked }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; check?: unknown };
      if (!res.ok) throw new Error(body.error || `The server answered ${res.status}.`);
      if (!admin) return;
      const result = qualityResultSchema.safeParse(body.check);
      if (!result.success) throw new Error("The quality check's results arrived in a shape this page cannot show.");
      try {
        saveQualityResult(localStorage, evaluationId, result.data);
      } catch {
        // Storage full or blocked: the results stay on screen until the page closes.
      }
      setQuality({ status: "done", result: result.data });
    } catch (err) {
      if (!admin) return;
      const message = err instanceof Error ? err.message : "The quality check failed.";
      setQuality({ status: "failed", message: `The quality check did not finish: ${message} (${Math.round((Date.now() - startedAt) / 1000)} s)` });
    }
  }

  async function runEvaluation(answers: Answers) {
    if (runAbortRef.current && !runAbortRef.current.signal.aborted) return; // one run at a time
    const run = new AbortController();
    runAbortRef.current = run;
    setPhase("running");
    setStage("scoring");
    setError("");
    const startedAt = Date.now();
    emitClientEvent("report_started");

    try {
      const res = await fetch("/api/assess", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-access-code": localStorage.getItem("accessCode") || "",
          "x-session-id": getOrCreateSessionId(),
        },
        body: JSON.stringify({ answers }),
        signal: run.signal,
      });

      // The saved code is no longer accepted: end the sign-in and ask for the
      // current code. Answers and any saved report stay in this browser.
      if (res.status === 401) {
        try {
          signOut(localStorage);
        } catch {
          // Storage blocked.
        }
        setPhase("signedOut");
        return;
      }
      if (!res.ok) {
        let message = "The evaluation could not start.";
        try {
          const body = (await res.json()) as { error?: string };
          if (body.error) message = body.error;
        } catch {
          message = `The server answered ${res.status}.`;
        }
        throw new Error(message);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response stream.");
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      while (!finished) {
        const { done, value } = await reader.read();
        if (done) break;
        const parsed = parseSseChunk(buffer + decoder.decode(value, { stream: true }));
        buffer = parsed.rest;
        for (const event of parsed.events) {
          if (event.type === "progress") {
            setStage(event.stage);
          } else if (event.type === "error") {
            throw new Error(event.message);
          } else if (event.type === "done") {
            const received = parseReport(event.report);
            if (!received) throw new Error("The report arrived in a shape this page cannot show. Please try again.");
            const finishedAt = new Date().toISOString();
            try {
              saveReport(localStorage, {
                report: received,
                answersFingerprint: fingerprintAnswers(answers),
                generatedAt: finishedAt,
                evaluationId: event.evaluationId,
              });
            } catch {
              // Storage full or blocked: the report stays on screen until the page closes.
            }
            setReport(received);
            setGeneratedAt(finishedAt);
            setAnswersChanged(false);
            setQuality({ status: "off" });
            setPhase("complete");
            emitClientEvent("report_completed", {
              duration_ms: Date.now() - startedAt,
              words_cut_short: received.wordsCutShort,
            });
            finished = true;
            if (event.evaluationId) void startQualityCheck(answers, received, event.evaluationId);
          }
        }
      }
      if (!finished) throw new Error("The connection closed before the report was finished. Please try again.");
    } catch (err) {
      if (run.signal.aborted) return; // stopped on purpose: the person left
      const message = err instanceof Error ? err.message : "Something went wrong. Please try again.";
      emitClientEvent("report_error", { duration_ms: Date.now() - startedAt, error_message: message.slice(0, 120) });
      setError(message);
      setPhase("error");
    } finally {
      if (runAbortRef.current === run) runAbortRef.current = null;
    }
  }

  // Started from the page's opening effect; an effect event, so the effect
  // does not re-run when the function is re-created.
  const runOnOpen = useEffectEvent((answers: Answers) => runEvaluation(answers));

  useEffect(() => {
    try {
      if (localStorage.getItem("authenticated") !== "true") {
        router.replace("/");
        return;
      }
    } catch {
      router.replace("/");
      return;
    }
    const answers = loadAnswers();
    if (!answers.venture.name.trim()) {
      router.replace("/assess");
      return;
    }

    if (!entryRef.current) {
      let generateRequested = false;
      let saved = null;
      try {
        generateRequested = consumeGenerationRequest(sessionStorage);
        saved = loadSavedReport(localStorage);
      } catch {
        // Storage blocked: nothing saved, nothing requested.
      }
      entryRef.current = decideReportEntry({ generateRequested, saved, currentFingerprint: fingerprintAnswers(answers) });
    }
    const entry = entryRef.current;

    /* eslint-disable react-hooks/set-state-in-effect -- the answers and the saved report live in browser storage, read after hydration */
    setVentureName(answers.venture.name.trim());
    const admin = localStorage.getItem("userRole") === "admin";
    setIsAdmin(admin);
    if (entry.action === "show_saved") {
      const saved = loadSavedReport(localStorage);
      if (saved) {
        const checked = admin && saved.evaluationId ? loadQualityResult(localStorage, saved.evaluationId) : null;
        if (checked) setQuality({ status: "done", result: checked });
        setReport(saved.report);
        setGeneratedAt(saved.generatedAt);
        setAnswersChanged(entry.answersChanged);
        setPhase("complete");
        return;
      }
    }
    if (entry.action !== "generate") {
      setPhase("ask");
      return;
    }
    /* eslint-enable react-hooks/set-state-in-effect */

    // Start on the next tick: in development React mounts, unmounts and
    // mounts again, and the unmount must cancel before a request is sent.
    const timer = window.setTimeout(() => runOnOpen(answers), 0);
    return () => {
      window.clearTimeout(timer);
      runAbortRef.current?.abort();
    };
  }, [router]);

  // Leaving the page stops a run started from a button on it.
  useEffect(() => () => runAbortRef.current?.abort(), []);

  function editAnswers() {
    router.push("/assess?from=report");
  }

  function startRun() {
    runEvaluation(loadAnswers());
  }

  function download() {
    if (!report) return;
    const blob = new Blob([reportToMarkdown(report, generatedAt)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const slug = report.venture.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "venture";
    link.download = `${slug}-ai-native-evaluation.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function startOver() {
    if (!window.confirm("Start a new evaluation? This removes your answers and this report from this browser.")) return;
    try {
      saveAnswers(emptyAnswers());
      clearProgress(localStorage);
      clearSavedReport(localStorage);
    } catch {
      // Storage blocked: nothing to remove.
    }
    router.push("/assess");
  }

  const header = (actions?: React.ReactNode) => (
    <div className="no-print sticky top-0 z-10 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 shadow-lg shadow-blue-900/10">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-3 lg:px-8">
        <span className="shrink-0 text-sm font-bold tracking-tight text-white sm:text-base">AI native evaluator</span>
        {actions}
      </div>
    </div>
  );

  const centered = (children: React.ReactNode) => (
    <div className="flex flex-1 flex-col bg-slate-50/50">
      {header()}
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-5 text-center">{children}</div>
      </div>
    </div>
  );

  const button = "rounded-xl px-6 py-2.5 font-medium transition-colors";
  const primary = `${button} bg-blue-600 text-white hover:bg-blue-700`;
  const secondary = `${button} border border-slate-200 text-slate-700 hover:bg-slate-50`;

  if (phase === "loading") return centered(null);

  if (phase === "ask") {
    return centered(
      <>
        <h1 className="text-xl font-bold text-slate-900">No report yet</h1>
        <p className="text-sm text-slate-600">
          There is no report for {ventureName || "your venture"} in this browser. Writing one takes {TYPICAL_RUN_MINUTES}{" "}
          minutes.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button onClick={startRun} className={primary}>
            Generate report
          </button>
          <button onClick={editAnswers} className={secondary}>
            Edit answers
          </button>
        </div>
      </>
    );
  }

  if (phase === "running") {
    const current = ASSESS_STAGES.indexOf(stage);
    return centered(
      <>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-slate-900">Evaluating {ventureName}</h1>
          <p className="text-sm text-slate-500">This usually takes {TYPICAL_RUN_MINUTES} minutes. Keep this tab open.</p>
        </div>
        <ol className="space-y-4 pt-4 text-left" aria-live="polite">
          {ASSESS_STAGES.map((s, i) => (
            <Step key={s} label={STAGE_LABELS[s]} status={i < current ? "done" : i === current ? "active" : "pending"} />
          ))}
        </ol>
      </>
    );
  }

  if (phase === "signedOut") {
    return centered(
      <>
        <h1 className="text-xl font-bold text-slate-900">Sign in again</h1>
        <p className="text-sm text-slate-600">{SIGN_IN_EXPIRED_MESSAGE}</p>
        <button onClick={() => router.push("/")} className={primary}>
          Sign in again
        </button>
      </>
    );
  }

  if (phase === "error" || !report) {
    return centered(
      <>
        <h1 className="text-xl font-bold text-slate-900">The evaluation did not finish</h1>
        <p role="alert" className="text-sm text-slate-600">
          {error || "Something went wrong. Please try again."}
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button onClick={startRun} className={primary}>
            Try again
          </button>
          <button onClick={editAnswers} className={secondary}>
            Edit answers
          </button>
        </div>
      </>
    );
  }

  const link = "min-h-11 sm:min-h-0 px-1 inline-flex items-center text-xs font-medium text-blue-100 hover:text-white transition-colors";
  return (
    <div className="flex flex-1 flex-col bg-white">
      {header(
        <nav className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1" aria-label="Report actions">
          {isAdmin && (
            <button onClick={() => router.push("/admin")} className={`${link} text-amber-300 hover:text-amber-100`}>
              Admin
            </button>
          )}
          <button onClick={() => window.print()} className={link}>
            Print or save as PDF
          </button>
          <button onClick={download} className={link}>
            Download
          </button>
          <button onClick={editAnswers} className={link}>
            Edit answers
          </button>
          <button onClick={startOver} className={link}>
            Start over
          </button>
        </nav>
      )}

      {answersChanged && (
        <div className="no-print border-b border-blue-200 bg-blue-50">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-3 py-2.5 text-sm sm:px-4 lg:px-8">
            <p className="text-blue-900">Your answers have changed since this report was written.</p>
            <button
              onClick={startRun}
              className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Generate again
            </button>
          </div>
        </div>
      )}

      <div className="flex-1">
        <div className="mx-auto max-w-3xl px-3 py-8 sm:px-4 lg:px-8 lg:py-10">
          <ReportView report={report} generatedAt={generatedAt} />
          {isAdmin && <QualityPanel state={quality} scorecard={report.scorecard} />}
          <p className="no-print mt-10 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
            This report is saved only in this browser. Print it, save it as a PDF or download it to keep a copy: clearing
            your browser data removes it.
          </p>
        </div>
      </div>
    </div>
  );
}

function Step({ label, status }: { label: string; status: "pending" | "active" | "done" }) {
  return (
    <li className="flex items-center gap-3">
      {status === "done" && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100">
          <svg aria-hidden="true" className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
          </svg>
        </span>
      )}
      {status === "active" && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
        </span>
      )}
      {status === "pending" && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100">
          <span className="h-2 w-2 rounded-full bg-slate-300" />
        </span>
      )}
      <span
        className={`text-sm font-medium ${status === "done" ? "text-emerald-700" : status === "active" ? "text-blue-700" : "text-slate-400"}`}
      >
        {label}
        <span className="sr-only">{status === "done" ? " (done)" : status === "active" ? " (in progress)" : ""}</span>
      </span>
    </li>
  );
}
