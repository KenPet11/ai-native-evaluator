// What the report page does when it opens, and how the report is kept.
//
// Writing a report is a paid run of about two minutes. It starts only when the
// person asks: "Generate report" on the review step, or a button on the report
// page. Opening, reloading or coming back to the page shows the report saved
// in this browser.
//
// Plain logic over a Storage-shaped object, so it is tested without a browser.

import { z } from "zod";
import { GENERATE_REQUEST_KEY, QUALITY_KEY, REPORT_KEY, type Answers } from "./assessment-data";
import { parseReport, type EvaluationReport } from "./report";
import { TEST_VERDICTS } from "./verdict";

type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface SavedReport {
  report: EvaluationReport;
  /** Fingerprint of the answers it was written from. */
  answersFingerprint: string;
  /** ISO time the run finished. */
  generatedAt: string;
  /** The report's row in the database, for the quality check; null when runs are not recorded. */
  evaluationId: string | null;
}

export type ReportEntry =
  /** The person asked for a run. */
  | { action: "generate" }
  /** Show what is saved. answersChanged: the answers were edited after it was written. */
  | { action: "show_saved"; answersChanged: boolean }
  /** Nothing saved and nothing asked for: offer a run, do not start one. */
  | { action: "ask" };

export function decideReportEntry(input: {
  generateRequested: boolean;
  saved: SavedReport | null;
  currentFingerprint: string;
}): ReportEntry {
  if (input.generateRequested) return { action: "generate" };
  if (input.saved) {
    return { action: "show_saved", answersChanged: input.saved.answersFingerprint !== input.currentFingerprint };
  }
  return { action: "ask" };
}

/**
 * Short, stable fingerprint of the answers. Used only to notice that the
 * answers changed after a report was written; not a security measure. Key
 * order does not matter.
 */
export function fingerprintAnswers(answers: Answers): string {
  const text = canonicalJson(answers);
  // cyrb53: two 32-bit rolling hashes combined into 53 bits.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Called when the person presses "Generate report" on the review step. */
export function requestGeneration(session: KeyValueStore): void {
  session.setItem(GENERATE_REQUEST_KEY, "1");
}

/** True once per request: reading the flag clears it, so a reload does not start another run. */
export function consumeGenerationRequest(session: KeyValueStore): boolean {
  const requested = session.getItem(GENERATE_REQUEST_KEY) === "1";
  if (requested) session.removeItem(GENERATE_REQUEST_KEY);
  return requested;
}

export function saveReport(local: KeyValueStore, saved: SavedReport): void {
  local.setItem(REPORT_KEY, JSON.stringify(saved));
}

/** The saved report, or null when there is none or it cannot be read. */
export function loadSavedReport(local: KeyValueStore): SavedReport | null {
  const raw = local.getItem(REPORT_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const report = parseReport(record.report);
    if (!report || typeof record.answersFingerprint !== "string" || typeof record.generatedAt !== "string") {
      return null;
    }
    const evaluationId = typeof record.evaluationId === "string" ? record.evaluationId : null;
    return { report, answersFingerprint: record.answersFingerprint, generatedAt: record.generatedAt, evaluationId };
  } catch {
    return null;
  }
}

export function clearSavedReport(local: KeyValueStore): void {
  local.removeItem(REPORT_KEY);
  local.removeItem(QUALITY_KEY);
}

// ============================================================
// The quality check's results, for an administrator
// ============================================================

/** What /api/judge returns to an administrator, kept with the report it checked. */
export const qualityResultSchema = z.object({
  checks: z.record(z.string(), z.enum(["pass", "fail"])),
  notes: z.record(z.string(), z.string()),
  passed: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  agreement: z.number().min(0).max(1).nullable(),
  compared: z.number().int().nonnegative(),
  judgeVerdicts: z.record(z.string(), z.enum(TEST_VERDICTS)),
  model: z.string(),
  durationMs: z.number().nonnegative(),
});

export type QualityResult = z.infer<typeof qualityResultSchema>;

export function saveQualityResult(local: KeyValueStore, evaluationId: string, result: QualityResult): void {
  local.setItem(QUALITY_KEY, JSON.stringify({ evaluationId, result }));
}

/** The saved results for this report, or null. */
export function loadQualityResult(local: KeyValueStore, evaluationId: string): QualityResult | null {
  const raw = local.getItem(QUALITY_KEY);
  if (!raw) return null;
  try {
    const parsed = z.object({ evaluationId: z.string(), result: qualityResultSchema }).safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.evaluationId === evaluationId ? parsed.data.result : null;
  } catch {
    return null;
  }
}
