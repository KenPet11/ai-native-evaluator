// The founder's answers, the form's steps, and what the browser keeps.
//
// Answers live only in the browser (localStorage). They are sent to the server
// to write a report and are never saved there.

import { DIMENSIONS, type DimensionId, type VentureShape } from "./standard";

export type FounderRead = "yes" | "no" | "not_sure";
export type VentureStage = "" | "idea" | "building" | "selling";
export type TeamSize = "" | "1" | "2-5" | "6-20" | "21+";
export type YesNo = "" | "yes" | "no";

export interface VentureProfile {
  name: string;
  /** What it does, in one sentence. */
  oneLine: string;
  /** Who it serves. */
  serves: string;
  stage: VentureStage;
  teamSize: TeamSize;
  /** Built with agents from the start. */
  builtWithAgents: YesNo;
  /** Competitors the founder names, for the market searches. Optional. */
  competitors: string;
}

export interface DimensionAnswers {
  /** The founder's own read of each test, by test id. */
  reads: Record<string, FounderRead>;
  /** What runs today, in the founder's words. */
  runsToday: string;
  /** Text read from an uploaded file, if any. */
  documentText: string;
}

export interface Answers {
  venture: VentureProfile;
  dimensions: Record<DimensionId, DimensionAnswers>;
}

function emptyDimension(): DimensionAnswers {
  return { reads: {}, runsToday: "", documentText: "" };
}

export function emptyAnswers(): Answers {
  return {
    venture: { name: "", oneLine: "", serves: "", stage: "", teamSize: "", builtWithAgents: "", competitors: "" },
    dimensions: {
      data: emptyDimension(),
      value: emptyDimension(),
      responsible: emptyDimension(),
      workflow: emptyDimension(),
      people: emptyDimension(),
      strategy: emptyDimension(),
    },
  };
}

export const EMPTY_ANSWERS: Answers = emptyAnswers();

/** What the venture's profile changes about which tests apply. */
export function ventureShape(venture: Pick<VentureProfile, "builtWithAgents" | "teamSize">): VentureShape {
  return { builtWithAgents: venture.builtWithAgents === "yes", teamOfOne: venture.teamSize === "1" };
}

// -- The form's steps --

export type StepConfig =
  | { type: "venture"; label: string }
  | { type: "dimension"; label: string; dimension: DimensionId }
  | { type: "review"; label: string };

const SHORT_LABELS: Record<DimensionId, string> = {
  data: "Data",
  value: "Value",
  responsible: "Responsible AI",
  workflow: "Workflows",
  people: "People",
  strategy: "Strategy",
};

export const STEP_CONFIGS: StepConfig[] = [
  { type: "venture", label: "Venture" },
  ...DIMENSIONS.map((d): StepConfig => ({ type: "dimension", label: SHORT_LABELS[d.id], dimension: d.id })),
  { type: "review", label: "Review" },
];

// -- What the browser keeps --
// Every key starts with this prefix, so the privacy page can tell people how
// to remove them all at once.
export const STORAGE_PREFIX = "ai-native-evaluator-";
export const STORAGE_KEY = `${STORAGE_PREFIX}answers`;
// Anonymous session UUID, generated on first visit. Used as the primary
// rate-limit key and to tie a run's events together. It means nothing without
// other data and is NOT tied to anyone's identity.
export const SESSION_ID_KEY = `${STORAGE_PREFIX}session-id`;
// The step the person was on, so "Continue" returns there.
export const STEP_KEY = `${STORAGE_PREFIX}step`;
// Names of uploaded files, by step, so the upload box shows them again after
// the person moves on. Kept apart from the answers: the names are never sent.
export const DOCUMENT_NAMES_KEY = `${STORAGE_PREFIX}document-names`;
// The welcome screen was seen.
export const SEEN_WELCOME_KEY = `${STORAGE_PREFIX}seen-welcome`;
// The last report, with when it was written (report-session.ts).
export const REPORT_KEY = `${STORAGE_PREFIX}report`;
// For an administrator only: the quality check's results on that report.
export const QUALITY_KEY = `${STORAGE_PREFIX}quality-check`;
// Set in sessionStorage when the person presses "Generate report", and read
// once by the report page, so only that button starts a paid run.
export const GENERATE_REQUEST_KEY = `${STORAGE_PREFIX}generate-request`;

/**
 * The longest text each field may hold. The form stops typing at these, and
 * /api/assess refuses anything longer. An uploaded file's text is cut to
 * DOCUMENT_TEXT_MAX when it is read.
 */
export const LIMITS = {
  name: 200,
  line: 500,
  competitors: 500,
  runsToday: 20_000,
  documentText: 100_000,
} as const;

type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const READS = new Set<FounderRead>(["yes", "no", "not_sure"]);
const STAGES = new Set<VentureStage>(["", "idea", "building", "selling"]);
const TEAM_SIZES = new Set<TeamSize>(["", "1", "2-5", "6-20", "21+"]);
const YES_NO = new Set<YesNo>(["", "yes", "no"]);

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/**
 * Read saved answers, keeping every field that has the right shape and
 * dropping anything else, so an old or damaged copy never breaks the form.
 */
export function parseAnswers(raw: string | null): Answers {
  const answers = emptyAnswers();
  if (!raw) return answers;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return answers;
  }
  if (!parsed || typeof parsed !== "object") return answers;
  const p = parsed as { venture?: Record<string, unknown>; dimensions?: Record<string, unknown> };
  const v = p.venture ?? {};
  answers.venture = {
    name: str(v.name),
    oneLine: str(v.oneLine),
    serves: str(v.serves),
    stage: STAGES.has(v.stage as VentureStage) ? (v.stage as VentureStage) : "",
    teamSize: TEAM_SIZES.has(v.teamSize as TeamSize) ? (v.teamSize as TeamSize) : "",
    builtWithAgents: YES_NO.has(v.builtWithAgents as YesNo) ? (v.builtWithAgents as YesNo) : "",
    competitors: str(v.competitors),
  };
  for (const d of DIMENSIONS) {
    const saved = p.dimensions?.[d.id];
    if (!saved || typeof saved !== "object") continue;
    const s = saved as { reads?: unknown; runsToday?: unknown; documentText?: unknown };
    const reads: Record<string, FounderRead> = {};
    if (s.reads && typeof s.reads === "object") {
      for (const [id, read] of Object.entries(s.reads)) {
        if (READS.has(read as FounderRead)) reads[id] = read as FounderRead;
      }
    }
    answers.dimensions[d.id] = { reads, runsToday: str(s.runsToday), documentText: str(s.documentText) };
  }
  return answers;
}

export function loadAnswers(): Answers {
  if (typeof window === "undefined") return emptyAnswers();
  try {
    return parseAnswers(localStorage.getItem(STORAGE_KEY));
  } catch {
    return emptyAnswers();
  }
}

export function saveAnswers(answers: Answers): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(answers));
  } catch {
    // Storage full or blocked: the answers stay on screen until the page closes.
  }
}

/** True once the founder has written anything worth coming back to. */
export function hasStarted(answers: Answers): boolean {
  return answers.venture.name.trim().length > 0;
}

/** The step saved by saveStep, or null when none is saved or it is out of range. */
export function loadSavedStep(storage: KeyValueStore, totalSteps: number): number | null {
  const raw = storage.getItem(STEP_KEY);
  const step = raw === null ? NaN : Number(raw);
  return Number.isInteger(step) && step >= 1 && step <= totalSteps ? step : null;
}

export function saveStep(storage: KeyValueStore, step: number): void {
  storage.setItem(STEP_KEY, String(step));
}

const MAX_DOCUMENT_NAME_LENGTH = 200;

/** Uploaded file names by dimension. Unreadable data reads as none. */
export function loadDocumentNames(storage: KeyValueStore): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(DOCUMENT_NAMES_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== ""
      )
    );
  } catch {
    return {};
  }
}

/** Save or (with "") forget the file name for one dimension; returns the new set. */
export function saveDocumentName(storage: KeyValueStore, slot: string, name: string): Record<string, string> {
  const names = loadDocumentNames(storage);
  if (name) names[slot] = name.slice(0, MAX_DOCUMENT_NAME_LENGTH);
  else delete names[slot];
  if (Object.keys(names).length === 0) storage.removeItem(DOCUMENT_NAMES_KEY);
  else storage.setItem(DOCUMENT_NAMES_KEY, JSON.stringify(names));
  return names;
}

/**
 * Forget the in-progress state that belongs to one set of answers: the step
 * and the uploaded file names. Called wherever the answers are reset.
 */
export function clearProgress(storage: KeyValueStore): void {
  for (const key of [STEP_KEY, DOCUMENT_NAMES_KEY]) storage.removeItem(key);
}

/**
 * Get the anonymous session UUID, creating one on first call. Safe to call
 * from anywhere in the browser; returns an empty string on the server.
 */
export function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = localStorage.getItem(SESSION_ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(SESSION_ID_KEY, id);
    }
    return id;
  } catch {
    // localStorage blocked or disabled: an ephemeral id still identifies the
    // current request within this page load.
    return crypto.randomUUID();
  }
}
