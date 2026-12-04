// The report's words keep only what the scorecard allows.

import { describe, expect, it } from "vitest";
import { emptyAnswers } from "./assessment-data";
import { reportWords } from "./evaluate";
import type { ResearchResult } from "./research";
import { scoreAnswers } from "./verdict";

const answers = emptyAnswers();
answers.venture.name = "Harbor Desk";
answers.venture.teamSize = "1";
answers.dimensions.data.runsToday = "Every ticket and correction is written to our run log.";
const scorecard = scoreAnswers(answers, [
  { id: "D3", verdict: "yes", quote: "Every ticket and correction is written", evidence: "", question: "" },
  { id: "D2", verdict: "no", quote: "", evidence: "", question: "" },
]);

const research: ResearchResult[] = [
  { title: "Market A", url: "https://a.example/one", host: "a.example", content: "..." },
  { title: "Market B", url: "https://b.example/two", host: "b.example", content: "..." },
];

const move = (testId: string, title = "Do it") => ({ testId, title, action: "This month, do it." });

describe("reportWords", () => {
  it("ties each next move to a test not met, takes its chapter from the standard, and stops at three", () => {
    const words = reportWords(
      {
        summary: " You run a run log. ",
        notes: [
          { dimension: "data", note: "D3 runs." },
          { dimension: "data", note: "A second note for the same dimension." },
          { dimension: "value", note: "  " },
        ],
        nextMoves: [
          move("D3"), // met: dropped
          move("P2"), // open until hiring: dropped
          move("Z9"), // not a test: dropped
          move("D2"),
          move("D2", "Again"), // one move per test
          move("V1"),
          move("S1"),
          move("S2"), // a fourth: dropped
        ],
        sourcesUsed: [2, 2, 7, 0],
      },
      scorecard,
      research
    );
    expect(words.summary).toBe("You run a run log.");
    expect(words.notes).toEqual({ data: "D3 runs." });
    expect(words.nextMoves.map((m) => [m.testId, m.chapter])).toEqual([
      ["D2", 6],
      ["V1", 18],
      ["S1", 2],
    ]);
    expect(words.sources).toEqual([{ title: "Market B", url: "https://b.example/two" }]);
  });
});
