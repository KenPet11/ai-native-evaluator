// The report: what /api/assess sends the browser, what the browser saves, and
// the markdown a founder downloads. The page draws it from this object; no
// model writes markup.
//
// Shared by the server and the browser: no server-only imports.

import { z } from "zod";
import { DIMENSIONS, DIMENSION_IDS, allTests, chapterLabel, getDimension, type DimensionId } from "./standard";
import { readDiffers, TEST_VERDICTS, type Scorecard, type ScoredTest, type TestVerdict } from "./verdict";

export interface NextMove {
  /** The failing test it answers. */
  testId: string;
  /** The Companion chapter that teaches it, from standard.ts, not the model. */
  chapter: number;
  title: string;
  action: string;
}

/** A web page the report's summary drew on. Only pages the searches returned. */
export interface ReportSource {
  title: string;
  url: string;
}

export interface EvaluationReport {
  venture: { name: string; oneLine: string };
  /** The venture in two or three sentences. Empty when the words were cut short. */
  summary: string;
  scorecard: Scorecard;
  /** A sentence or two per dimension on its verdict. */
  notes: Partial<Record<DimensionId, string>>;
  /** At most three. */
  nextMoves: NextMove[];
  sources: ReportSource[];
  /**
   * The scorecard is complete but the report's words (summary, notes and next
   * moves) could not be written.
   */
  wordsCutShort: boolean;
}

export const MAX_NEXT_MOVES = 3;

export const VERDICT_LABELS: Record<TestVerdict, string> = { yes: "Yes", no: "No", unconfirmed: "Unconfirmed" };
export const DIMENSION_VERDICT_LABELS = {
  meets: "Meets the standard",
  falls_short: "Falls short",
  unconfirmed: "Unconfirmed",
} as const;
export const READ_LABELS = { yes: "Yes", no: "No", not_sure: "Not sure" } as const;

/** The test's wording, by id (the agent-native W1+3 included). */
const TEST_TEXT = new Map(allTests().map((t) => [t.id, t.text]));
export function testText(id: string): string {
  return TEST_TEXT.get(id) ?? id;
}

// -- Reading a saved or received report --
// The browser keeps the report in localStorage and receives it from the
// server; both are checked against this shape before use, so an old or
// damaged copy is never drawn.

const testSchema = z.object({
  id: z.string(),
  verdict: z.enum(TEST_VERDICTS),
  quote: z.string().nullable(),
  evidence: z.string(),
  question: z.string().nullable(),
  founderRead: z.enum(["yes", "no", "not_sure"]).nullable(),
  openUntilHiring: z.boolean(),
  quoteNotFound: z.boolean(),
});

const dimensionIdSchema = z.enum(DIMENSION_IDS as [DimensionId, ...DimensionId[]]);

export const evaluationReportSchema = z.object({
  venture: z.object({ name: z.string(), oneLine: z.string() }),
  summary: z.string(),
  scorecard: z.object({
    dimensions: z.array(
      z.object({
        id: dimensionIdSchema,
        verdict: z.enum(["meets", "falls_short", "unconfirmed"]),
        testsMet: z.number().int().nonnegative(),
        testsTotal: z.number().int().nonnegative(),
        tests: z.array(testSchema),
      })
    ),
    aiNative: z.boolean(),
    testsMet: z.number().int().nonnegative(),
    testsTotal: z.number().int().nonnegative(),
    quotesNotFound: z.number().int().nonnegative(),
    builtWithAgents: z.boolean(),
    teamOfOne: z.boolean(),
  }),
  notes: z.partialRecord(dimensionIdSchema, z.string()),
  nextMoves: z
    .array(z.object({ testId: z.string(), chapter: z.number().int(), title: z.string(), action: z.string() }))
    .max(MAX_NEXT_MOVES),
  sources: z.array(z.object({ title: z.string(), url: z.url({ protocol: /^https?$/ }) })),
  wordsCutShort: z.boolean(),
}) satisfies z.ZodType<EvaluationReport>;

/** The report if it has the right shape, otherwise null. */
export function parseReport(raw: unknown): EvaluationReport | null {
  const parsed = evaluationReportSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// -- Markdown, for "Download" --

function quoteLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function testLines(test: ScoredTest): string[] {
  const lines = [`- **${test.id} ${VERDICT_LABELS[test.verdict]}.** ${testText(test.id)}`];
  if (test.quote) lines.push(`  - You wrote: "${quoteLine(test.quote)}"`);
  if (test.evidence) lines.push(`  - ${test.evidence}`);
  if (test.founderRead && readDiffers(test.founderRead, test.verdict)) {
    lines.push(`  - Your own read was ${READ_LABELS[test.founderRead]}.`);
  }
  if (test.question) lines.push(`  - To ask: ${test.question}`);
  return lines;
}

/** The whole report as markdown. */
export function reportToMarkdown(report: EvaluationReport, generatedAt: string | null): string {
  const { scorecard } = report;
  const out: string[] = [`# ${report.venture.name}: AI native evaluation`, ""];
  if (generatedAt) out.push(`Written ${generatedAt.slice(0, 10)}.`, "");
  if (report.wordsCutShort) {
    out.push("_The report's words could not be written. The scorecard below is complete._", "");
  }
  if (report.summary) out.push(report.summary, "");

  out.push(
    "## Scorecard",
    "",
    scorecard.aiNative
      ? "Every dimension meets the standard: the venture is AI native."
      : `${scorecard.testsMet} of ${scorecard.testsTotal} tests met. The venture is AI native when all six dimensions meet the standard.`,
    "",
    "| Dimension | Verdict | Tests met |",
    "|---|---|---|"
  );
  for (const d of scorecard.dimensions) {
    out.push(`| ${getDimension(d.id).name} | ${DIMENSION_VERDICT_LABELS[d.verdict]} | ${d.testsMet} of ${d.testsTotal} |`);
  }
  out.push("");

  for (const d of scorecard.dimensions) {
    const dimension = getDimension(d.id);
    out.push(`## ${dimension.name}: ${DIMENSION_VERDICT_LABELS[d.verdict]}`, "");
    const note = report.notes[d.id];
    if (note) out.push(note, "");
    for (const test of d.tests) out.push(...testLines(test));
    out.push("");
  }

  if (report.nextMoves.length > 0) {
    out.push("## Next moves", "");
    report.nextMoves.forEach((move, i) => {
      out.push(`${i + 1}. **${move.title}** (${move.testId}) ${move.action} See ${chapterLabel(move.chapter)}.`);
    });
    out.push("");
  }

  if (report.sources.length > 0) {
    out.push("## Sources", "");
    for (const s of report.sources) out.push(`- [${s.title}](${s.url})`);
    out.push("");
  }

  out.push(
    "---",
    "",
    `Judged against the course's standard: ${DIMENSIONS.length} dimensions, ${scorecard.testsTotal} yes/no tests. ` +
      "Yes means your words show it running today; No means it is a plan or does not happen; Unconfirmed means nothing you gave answers it."
  );
  return out.join("\n");
}
