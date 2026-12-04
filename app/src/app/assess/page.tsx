"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import ProgressIndicator from "@/components/ProgressIndicator";
import VentureStep from "@/components/VentureStep";
import DimensionStep from "@/components/DimensionStep";
import ReviewStep from "@/components/ReviewStep";
import WelcomeOverlay from "@/components/WelcomeOverlay";
import SectionTransition from "@/components/SectionTransition";
import {
  type Answers,
  type FounderRead,
  STEP_CONFIGS,
  STORAGE_KEY,
  SEEN_WELCOME_KEY,
  emptyAnswers,
  loadAnswers,
  parseAnswers,
  saveAnswers,
  hasStarted,
  ventureShape,
  getOrCreateSessionId,
  loadSavedStep,
  saveStep,
  loadDocumentNames,
  saveDocumentName,
  clearProgress,
} from "@/lib/assessment-data";
import { getDimension, type DimensionId } from "@/lib/standard";
import { signOut } from "@/lib/sign-in";
import { clearSavedReport, loadSavedReport, requestGeneration } from "@/lib/report-session";
import { emitClientEvent } from "@/lib/client-events";

const TOTAL_STEPS = STEP_CONFIGS.length;
const STEP_LABELS = STEP_CONFIGS.map((s) => s.label);

// A short page before these steps, when moving forward one step at a time.
const SECTION_TRANSITIONS: Record<
  number,
  { partNumber: number; totalParts: number; title: string; description: string; timeEstimate: string }
> = {
  2: {
    partNumber: 1,
    totalParts: 2,
    title: "The six dimensions",
    description:
      "One step for each dimension of AI strategy. Each shows the dimension's yes/no tests. Give your own read of each, then describe what actually runs today. The evaluator answers each test from your words.",
    timeEstimate: "About 3 minutes a dimension",
  },
  [TOTAL_STEPS]: {
    partNumber: 2,
    totalParts: 2,
    title: "Review",
    description: "Check what you have written. Click any section to go back and change it.",
    timeEstimate: "About a minute",
  },
};

export default function AssessPage() {
  const [authed, setAuthed] = useState(false);
  const [step, setStep] = useState(1);
  const [data, setData] = useState<Answers>(emptyAnswers);
  // The answers as last saved, for changes that land after an await (a file
  // upload): building them from a render's `data` would drop anything typed
  // in the meantime.
  const dataRef = useRef<Answers>(emptyAnswers());
  const [documentNames, setDocumentNames] = useState<Record<string, string>>({});
  const [showResume, setShowResume] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [showTransition, setShowTransition] = useState<number | null>(null);
  const [animating, setAnimating] = useState(false);
  // A report for these answers, or earlier ones, is saved in this browser.
  const [hasSavedReport, setHasSavedReport] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const replaceData = useCallback((next: Answers) => {
    dataRef.current = next;
    setData(next);
  }, []);

  /** Change the answers from their latest saved state, and save the result. */
  const updateData = useCallback(
    (change: (current: Answers) => Answers) => {
      const next = change(dataRef.current);
      replaceData(next);
      saveAnswers(next);
    },
    [replaceData]
  );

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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only sign-in check after hydration; the server renders this page without the browser's storage
    setAuthed(true);
    getOrCreateSessionId();
    emitClientEvent("assessment_started");
    const loaded = loadAnswers();
    replaceData(loaded);
    // From the report's "Edit answers": straight to the review, with no
    // "Welcome back" prompt.
    const fromReport = new URLSearchParams(window.location.search).get("from") === "report";
    if (fromReport) window.history.replaceState(null, "", "/assess");
    try {
      // Return to the step the person left, behind the "Welcome back" prompt.
      const savedStep = fromReport ? TOTAL_STEPS : loadSavedStep(localStorage, TOTAL_STEPS);
      if (savedStep) setStep(savedStep);
      setDocumentNames(loadDocumentNames(localStorage));
      setHasSavedReport(loadSavedReport(localStorage) !== null);
      if (hasStarted(loaded) && !fromReport) setShowResume(true);
      else if (!localStorage.getItem(SEEN_WELCOME_KEY)) setShowWelcome(true);
    } catch {
      // Storage blocked: start at step 1.
    }

    // Another tab changed the answers: show its copy, so neither tab
    // overwrites the other's work.
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) replaceData(parseAnswers(e.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [router, replaceData]);

  useEffect(() => {
    if (!authed) return;
    try {
      saveStep(localStorage, step);
    } catch {
      // Storage blocked: a reload starts at step 1.
    }
    emitClientEvent("assessment_step_reached", { step });
  }, [step, authed]);

  function goToStep(target: number, skipTransition = false) {
    // Section pages show only when moving forward one step.
    if (!skipTransition && target === step + 1 && SECTION_TRANSITIONS[target]) {
      setShowTransition(target);
      return;
    }
    setAnimating(true);
    setTimeout(() => {
      setStep(target);
      setAnimating(false);
      contentRef.current?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    }, 150);
  }

  function dismissTransition() {
    const target = showTransition!;
    setShowTransition(null);
    goToStep(target, true);
  }

  function handleStartFresh() {
    const empty = emptyAnswers();
    replaceData(empty);
    saveAnswers(empty);
    try {
      clearProgress(localStorage);
      // The report belongs to the answers just removed.
      clearSavedReport(localStorage);
    } catch {
      // Storage blocked: nothing to clear.
    }
    setDocumentNames({});
    setHasSavedReport(false);
    setShowResume(false);
    setStep(1);
    try {
      if (!localStorage.getItem(SEEN_WELCOME_KEY)) setShowWelcome(true);
    } catch {
      // Storage blocked: skip the welcome.
    }
  }

  /** Start a paid run: the report page reads the request once and starts it. */
  function handleGenerate() {
    try {
      requestGeneration(sessionStorage);
    } catch {
      // Storage blocked: the report page offers its own Generate button.
    }
    emitClientEvent("assessment_completed");
    router.push("/assess/report");
  }

  function handleWelcomeDismiss() {
    setShowWelcome(false);
    try {
      localStorage.setItem(SEEN_WELCOME_KEY, "true");
    } catch {
      // Storage blocked: the welcome shows again next time.
    }
  }

  if (!authed) return null;

  const header = (
    <div className="sticky top-0 z-10 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 shadow-lg shadow-blue-900/10">
      <div className="max-w-6xl mx-auto px-3 sm:px-4 lg:px-6">
        <div className="flex items-center justify-between py-2 sm:py-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-sm sm:text-base font-bold text-white tracking-tight">AI native evaluator</span>
            <span className="hidden sm:inline-block text-xs font-medium text-blue-200 bg-white/10 px-2.5 py-0.5 rounded-full">
              {STEP_LABELS[step - 1]}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-xs font-semibold text-blue-100">
              {step}/{TOTAL_STEPS}
            </span>
            <div className="w-px h-4 bg-white/20" />
            {typeof window !== "undefined" && localStorage.getItem("userRole") === "admin" && (
              <>
                <button
                  onClick={() => router.push("/admin")}
                  className="min-h-11 sm:min-h-0 px-1 inline-flex items-center text-xs text-amber-300 hover:text-amber-100 font-medium transition-colors"
                >
                  Admin
                </button>
                <div className="w-px h-4 bg-white/20" />
              </>
            )}
            <button
              onClick={() => {
                // Answers stay in this browser; the sign-in does not.
                signOut(localStorage);
                router.push("/");
              }}
              className="min-h-11 sm:min-h-0 px-1 inline-flex items-center text-xs text-blue-200 hover:text-white transition-colors"
            >
              Save &amp; sign out
            </button>
          </div>
        </div>
        <div className="pb-3">
          <ProgressIndicator
            currentStep={step}
            totalSteps={TOTAL_STEPS}
            labels={STEP_LABELS}
            onNavigate={(s) => {
              setShowTransition(null);
              goToStep(s, true);
            }}
          />
        </div>
      </div>
    </div>
  );

  if (showResume) {
    return (
      <div className="flex-1 flex items-center justify-center px-4 bg-gradient-to-b from-white via-blue-50/30 to-white">
        <div className="w-full max-w-md text-center space-y-5">
          <h2 className="text-xl font-bold text-slate-900">Welcome back</h2>
          <p className="text-slate-600 text-sm leading-relaxed">
            You have saved answers for <span className="font-semibold text-slate-900">{data.venture.name}</span>. Pick
            up where you left off?
          </p>
          <div className="flex gap-3 justify-center pt-2">
            <button
              onClick={() => setShowResume(false)}
              className="px-6 py-2.5 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors shadow-sm"
            >
              Continue
            </button>
            <button
              onClick={handleStartFresh}
              className="px-6 py-2.5 border border-slate-200 text-slate-700 rounded-xl font-medium hover:bg-slate-50 transition-colors"
            >
              Start fresh
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (showTransition && SECTION_TRANSITIONS[showTransition]) {
    const t = SECTION_TRANSITIONS[showTransition];
    return (
      <div className="flex-1 flex flex-col bg-slate-50/50">
        {header}
        <SectionTransition
          partNumber={t.partNumber}
          totalParts={t.totalParts}
          title={t.title}
          description={t.description}
          timeEstimate={t.timeEstimate}
          onContinue={dismissTransition}
          onBack={() => setShowTransition(null)}
        />
      </div>
    );
  }

  const config = STEP_CONFIGS[step - 1];
  const shape = ventureShape(data.venture);

  function updateDimension(id: DimensionId, change: (d: Answers["dimensions"][DimensionId]) => Answers["dimensions"][DimensionId]) {
    updateData((current) => ({ ...current, dimensions: { ...current.dimensions, [id]: change(current.dimensions[id]) } }));
  }

  function setDocName(slot: string, name: string) {
    try {
      setDocumentNames(saveDocumentName(localStorage, slot, name));
    } catch {
      // Storage blocked: the name shows until the step changes.
      setDocumentNames((names) => ({ ...names, [slot]: name }));
    }
  }

  let title = "";
  let intro = "";
  if (config.type === "venture") {
    title = "About the venture";
    intro = "The basics first. They decide which tests apply: a venture built with agents from the start, or a team of one, is judged a little differently.";
  } else if (config.type === "dimension") {
    const d = getDimension(config.dimension);
    title = d.name;
    intro = d.definition;
  } else {
    title = "Review your answers";
    intro = "Check what you have written. The evaluator answers each test only from your words and files.";
  }

  return (
    <div className="flex-1 flex flex-col bg-slate-50/50">
      {showWelcome && <WelcomeOverlay onStart={handleWelcomeDismiss} stepCount={TOTAL_STEPS} />}
      {header}

      <div className="flex-1 overflow-y-auto" ref={contentRef}>
        <div
          className={`max-w-5xl mx-auto px-3 sm:px-4 lg:px-8 py-6 sm:py-8 transition-all duration-200 ${
            animating ? "opacity-0 translate-x-4" : "opacity-100 translate-x-0"
          }`}
        >
          <div className="mb-8 max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3 tracking-tight">{title}</h1>
            <p className="text-base text-slate-600 leading-relaxed">{intro}</p>
          </div>

          {config.type === "venture" && (
            <div className="max-w-2xl bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 lg:p-8 shadow-sm">
              <VentureStep
                data={data.venture}
                onChange={(venture) => updateData((current) => ({ ...current, venture }))}
              />
            </div>
          )}

          {config.type === "dimension" && (
            <DimensionStep
              key={config.dimension}
              dimension={getDimension(config.dimension)}
              shape={shape}
              answers={data.dimensions[config.dimension]}
              onReadChange={(testId: string, read: FounderRead) =>
                updateDimension(config.dimension, (d) => ({ ...d, reads: { ...d.reads, [testId]: read } }))
              }
              onRunsTodayChange={(runsToday) => updateDimension(config.dimension, (d) => ({ ...d, runsToday }))}
              onDocumentTextChange={(documentText) =>
                updateDimension(config.dimension, (d) => ({ ...d, documentText }))
              }
              fileName={documentNames[config.dimension] ?? ""}
              onFileNameChange={(name) => setDocName(config.dimension, name)}
            />
          )}

          {config.type === "review" && (
            <div className="max-w-2xl">
              <ReviewStep data={data} onJumpToStep={(s) => goToStep(s, true)} />
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 lg:px-8 py-3 sm:py-4 flex items-center justify-between">
          <button
            onClick={() => goToStep(Math.max(1, step - 1))}
            disabled={step === 1}
            className="px-4 py-2.5 text-sm font-medium text-slate-500 hover:text-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            ← Back
          </button>
          {step < TOTAL_STEPS ? (
            <button
              onClick={() => goToStep(step + 1)}
              className="px-6 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm"
            >
              Next →
            </button>
          ) : (
            <div className="flex items-center gap-3 sm:gap-4">
              {hasSavedReport && (
                <button
                  onClick={() => router.push("/assess/report")}
                  className="px-2 py-2.5 text-sm font-medium text-blue-700 hover:text-blue-900 transition-colors"
                >
                  See your last report
                </button>
              )}
              <button
                onClick={handleGenerate}
                disabled={!hasStarted(data)}
                className="px-6 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
              >
                Generate report →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
