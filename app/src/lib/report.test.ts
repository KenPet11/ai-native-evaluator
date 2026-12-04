// The report object: checked before it is drawn, and downloadable as markdown.

import { describe, expect, it } from "vitest";
import { emptyAnswers } from "./assessment-data";
import { parseReport, reportToMarkdown, type EvaluationReport } from "./report";
import { scoreAnswers } from "./verdict";

function sampleReport(change: (r: EvaluationReport) => void = () => {}): EvaluationReport {
  const answers = emptyAnswers();
  answers.venture.name = "Harbor Desk";
  answers.venture.teamSize = "2-5";
  answers.dimensions.data.runsToday = "Every ticket and correction is written to our run log.";
  answers.dimensions.data.reads = { D1: "yes" };
  const scorecard = scoreAnswers(answers, [
    { id: "D3", verdict: "yes", quote: "Every ticket and correction is written", evidence: "A run log exists.", question: "" },
    { id: "D2", verdict: "no", quote: "", evidence: "No shared definitions.", question: "" },
  ]);
  const report: EvaluationReport = {
    venture: { name: "Harbor Desk", oneLine: "Agents for tenant requests" },
    summary: "You answer tenant requests with agents.",
    scorecard,
    notes: { data: "D3 runs; D2 does not." },
    nextMoves: [{ testId: "D2", chapter: 6, title: "Write one glossary", action: "Define each metric once." }],
    sources: [{ title: "Property management software market", url: "https://example.com/market" }],
    wordsCutShort: false,
  };
  change(report);
  return report;
}

describe("parseReport", () => {
  it("accepts a report and survives a trip through JSON", () => {
    const report = sampleReport();
    expect(parseReport(JSON.parse(JSON.stringify(report)))).toEqual(report);
  });

  it("refuses a source that is not a web address, so no script link is ever drawn", () => {
    expect(parseReport(sampleReport((r) => (r.sources = [{ title: "x", url: "javascript:alert(1)" }])))).toBeNull();
    expect(parseReport(sampleReport((r) => (r.sources = [{ title: "x", url: "data:text/html,hi" }])))).toBeNull();
  });

  it("refuses more than three next moves, unknown verdicts and missing parts", () => {
    const move = { testId: "D2", chapter: 6, title: "t", action: "a" };
    expect(parseReport(sampleReport((r) => (r.nextMoves = [move, move, move, move])))).toBeNull();
    const bad = JSON.parse(JSON.stringify(sampleReport()));
    bad.scorecard.dimensions[0].tests[0].verdict = "maybe";
    expect(parseReport(bad)).toBeNull();
    expect(parseReport({ summary: "only this" })).toBeNull();
    expect(parseReport(null)).toBeNull();
  });
});

describe("reportToMarkdown", () => {
  it("writes the scorecard, each test with its quote, the differing read and the next moves", () => {
    const md = reportToMarkdown(sampleReport(), "2026-12-03T19:00:00.000Z");
    expect(md).toContain("# Harbor Desk: AI native evaluation");
    expect(md).toContain("Written 2026-12-03.");
    expect(md).toContain("| Data and infrastructure | Falls short | 1 of 5 |");
    expect(md).toContain('You wrote: "Every ticket and correction is written"');
    expect(md).toContain("Your own read was Yes.");
    expect(md).toContain("**Write one glossary** (D2)");
    expect(md).toContain("Chapter 6: The knowledge base");
    expect(md).toContain("[Property management software market](https://example.com/market)");
    expect(md).toContain("To ask:");
  });

  it("says when the words are missing", () => {
    const md = reportToMarkdown(sampleReport((r) => Object.assign(r, { wordsCutShort: true, summary: "", notes: {}, nextMoves: [] })), null);
    expect(md).toContain("could not be written");
    expect(md).not.toContain("## Next moves");
  });
});
