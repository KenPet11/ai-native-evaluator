// A paid run starts only when asked for; the saved report is shown otherwise.

import { describe, expect, it } from "vitest";
import { emptyAnswers, GENERATE_REQUEST_KEY, REPORT_KEY } from "./assessment-data";
import type { EvaluationReport } from "./report";
import {
  clearSavedReport,
  consumeGenerationRequest,
  decideReportEntry,
  fingerprintAnswers,
  loadSavedReport,
  requestGeneration,
  saveReport,
  type SavedReport,
} from "./report-session";
import { scoreAnswers } from "./verdict";

function memoryStore() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
}

function saved(): SavedReport {
  const answers = emptyAnswers();
  answers.venture.name = "Harbor Desk";
  const report: EvaluationReport = {
    venture: { name: "Harbor Desk", oneLine: "" },
    summary: "",
    scorecard: scoreAnswers(answers, []),
    notes: {},
    nextMoves: [],
    sources: [],
    wordsCutShort: true,
  };
  return { report, answersFingerprint: fingerprintAnswers(answers), generatedAt: "2026-12-03T19:00:00.000Z", evaluationId: null };
}

describe("decideReportEntry", () => {
  it("generates only when asked", () => {
    expect(decideReportEntry({ generateRequested: true, saved: saved(), currentFingerprint: "x" })).toEqual({ action: "generate" });
    expect(decideReportEntry({ generateRequested: false, saved: null, currentFingerprint: "x" })).toEqual({ action: "ask" });
  });

  it("shows the saved report, noting when the answers changed since", () => {
    const s = saved();
    expect(decideReportEntry({ generateRequested: false, saved: s, currentFingerprint: s.answersFingerprint })).toEqual({
      action: "show_saved",
      answersChanged: false,
    });
    expect(decideReportEntry({ generateRequested: false, saved: s, currentFingerprint: "other" })).toEqual({
      action: "show_saved",
      answersChanged: true,
    });
  });
});

describe("fingerprintAnswers", () => {
  it("ignores key order and notices any change", () => {
    const a = emptyAnswers();
    a.venture.name = "Harbor Desk";
    const reordered = JSON.parse(JSON.stringify({ dimensions: a.dimensions, venture: a.venture }));
    expect(fingerprintAnswers(reordered)).toBe(fingerprintAnswers(a));
    const b = emptyAnswers();
    b.venture.name = "Harbor Desk.";
    expect(fingerprintAnswers(b)).not.toBe(fingerprintAnswers(a));
  });
});

describe("the generate request", () => {
  it("is read once, so a reload does not start a second run", () => {
    const session = memoryStore();
    expect(consumeGenerationRequest(session)).toBe(false);
    requestGeneration(session);
    expect(session.map.has(GENERATE_REQUEST_KEY)).toBe(true);
    expect(consumeGenerationRequest(session)).toBe(true);
    expect(consumeGenerationRequest(session)).toBe(false);
  });
});

describe("the saved report", () => {
  it("round-trips, and reads as none when missing, damaged or the wrong shape", () => {
    const local = memoryStore();
    expect(loadSavedReport(local)).toBeNull();
    const s = saved();
    saveReport(local, s);
    expect(loadSavedReport(local)).toEqual(s);
    local.setItem(REPORT_KEY, "{not json");
    expect(loadSavedReport(local)).toBeNull();
    local.setItem(REPORT_KEY, JSON.stringify({ ...s, report: { summary: "old shape" } }));
    expect(loadSavedReport(local)).toBeNull();
    saveReport(local, s);
    clearSavedReport(local);
    expect(loadSavedReport(local)).toBeNull();
  });
});
