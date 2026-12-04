// The verdicts, set by code from the model's answers (design: "The standard").
//
// The model answers each test with a verdict, a quote from the founder, a line
// of evidence and, when unconfirmed, a question. Code then:
//   - checks the quote is in what the founder wrote. A Yes whose quote cannot
//     be found becomes Unconfirmed; any other quote that cannot be found is
//     dropped, so the report never shows words the founder did not write.
//   - keeps P2 and P4 Unconfirmed for a team of one.
//   - sets each dimension's verdict: every test Yes meets the standard, any No
//     falls short, otherwise unconfirmed.
//
// Shared by the server and the report page: no server-only imports.

import { ventureShape, type Answers, type FounderRead } from "./assessment-data";
import { DIMENSIONS, isOpenForVenture, testsFor, type DimensionId } from "./standard";

export type TestVerdict = "yes" | "no" | "unconfirmed";
export type DimensionVerdict = "meets" | "falls_short" | "unconfirmed";

export const TEST_VERDICTS = ["yes", "no", "unconfirmed"] as const satisfies readonly TestVerdict[];

/** One test as the model answered it, before code checks it. */
export interface ModelTestAnswer {
  id: string;
  verdict: TestVerdict;
  /** The founder's words that show the answer; "" for none. */
  quote: string;
  /** One line on why. */
  evidence: string;
  /** For Unconfirmed: the question that would settle it; "" otherwise. */
  question: string;
}

export interface ScoredTest {
  id: string;
  verdict: TestVerdict;
  /** The founder's own words, found in what they wrote; null when there is none. */
  quote: string | null;
  evidence: string;
  /** The question to ask; set only when the verdict is Unconfirmed. */
  question: string | null;
  /** The founder's own read in the form; null when they gave none. */
  founderRead: FounderRead | null;
  /** P2 or P4 for a team of one: open until the venture hires. */
  openUntilHiring: boolean;
  /** The model said Yes, but its quote is not in the founder's text. */
  quoteNotFound: boolean;
}

export interface ScoredDimension {
  id: DimensionId;
  verdict: DimensionVerdict;
  testsMet: number;
  testsTotal: number;
  tests: ScoredTest[];
}

export interface Scorecard {
  dimensions: ScoredDimension[];
  /** Every dimension meets the standard. */
  aiNative: boolean;
  testsMet: number;
  testsTotal: number;
  /** Yes answers made Unconfirmed because their quote was not found. */
  quotesNotFound: number;
  builtWithAgents: boolean;
  teamOfOne: boolean;
}

/** Every test Yes meets the standard; any No falls short; otherwise unconfirmed. */
export function dimensionVerdict(verdicts: readonly TestVerdict[]): DimensionVerdict {
  if (verdicts.length > 0 && verdicts.every((v) => v === "yes")) return "meets";
  if (verdicts.some((v) => v === "no")) return "falls_short";
  return "unconfirmed";
}

/**
 * True when the founder's read and the verdict disagree in a way worth
 * showing: they read Yes and it is not, or they read No and it is.
 */
export function readDiffers(read: FounderRead | null, verdict: TestVerdict): boolean {
  return (read === "yes" && verdict !== "yes") || (read === "no" && verdict === "yes");
}

// -- Quotes --

/** A quote must have at least this many words to count as evidence. */
const MIN_QUOTE_WORDS = 3;

/**
 * Text reduced to its words: lower case, letters and digits only, one space
 * between words. Punctuation, quotation marks, line breaks and markdown do
 * not stop a quote from matching; a changed or added word does.
 */
export function wordsOnly(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Everything the founder wrote, which quotes must come from. */
export function founderText(answers: Answers): string {
  const { venture } = answers;
  const parts = [venture.name, venture.oneLine, venture.serves, venture.competitors];
  for (const d of DIMENSIONS) {
    parts.push(answers.dimensions[d.id].runsToday, answers.dimensions[d.id].documentText);
  }
  return parts.filter((p) => p.trim()).join("\n");
}

/**
 * True when the quote is the founder's own words. A quote may skip text with
 * an ellipsis; its parts must then appear in order.
 *
 * @param founderWords the founder's text after wordsOnly()
 */
export function quoteIsFounders(quote: string, founderWords: string): boolean {
  const parts = quote
    .split(/\.{3}|…|\[\s*\.\.\.\s*\]/)
    .map(wordsOnly)
    .filter(Boolean);
  const wordCount = parts.reduce((n, p) => n + p.split(" ").length, 0);
  if (wordCount < MIN_QUOTE_WORDS) return false;
  // Padded with spaces, so a part matches whole words only.
  const haystack = ` ${founderWords} `;
  let from = 0;
  for (const part of parts) {
    const at = haystack.indexOf(` ${part} `, from);
    if (at === -1) return false;
    from = at + part.length + 1;
  }
  return true;
}

// -- Scoring --

export const OPEN_EVIDENCE = "Open until the venture hires: a team of one has no one to coach, hire or promote yet.";
const OPEN_QUESTION = "Once you hire, how will this work?";
const NO_ANSWER_EVIDENCE = "The evaluator gave no answer for this test.";
const QUOTE_NOT_FOUND_EVIDENCE = "The evaluator's answer could not be matched to your own words, so it stays unconfirmed.";

function fallbackQuestion(testText: string): string {
  return `Does this run today, and where could someone see it? "${testText}"`;
}

/** Turn the model's answers into the scorecard, applying the rules above. */
export function scoreAnswers(answers: Answers, modelAnswers: readonly ModelTestAnswer[]): Scorecard {
  const shape = ventureShape(answers.venture);
  const founderWords = wordsOnly(founderText(answers));
  const byId = new Map<string, ModelTestAnswer>();
  for (const answer of modelAnswers) if (!byId.has(answer.id)) byId.set(answer.id, answer);

  let quotesNotFound = 0;
  const dimensions = DIMENSIONS.map((dimension): ScoredDimension => {
    const reads = answers.dimensions[dimension.id].reads;
    const tests = testsFor(dimension, shape).map((test): ScoredTest => {
      const founderRead = reads[test.id] ?? null;
      const base = { id: test.id, founderRead, openUntilHiring: false, quoteNotFound: false };

      if (isOpenForVenture(test.id, shape)) {
        return { ...base, verdict: "unconfirmed", quote: null, evidence: OPEN_EVIDENCE, question: OPEN_QUESTION, openUntilHiring: true };
      }

      const answer = byId.get(test.id);
      if (!answer) {
        return { ...base, verdict: "unconfirmed", quote: null, evidence: NO_ANSWER_EVIDENCE, question: fallbackQuestion(test.text) };
      }

      const quote = answer.quote.trim();
      const found = quote !== "" && quoteIsFounders(quote, founderWords);
      const question = answer.question.trim() || fallbackQuestion(test.text);

      if (answer.verdict === "yes" && !found) {
        quotesNotFound += 1;
        return { ...base, verdict: "unconfirmed", quote: null, evidence: QUOTE_NOT_FOUND_EVIDENCE, question, quoteNotFound: true };
      }
      return {
        ...base,
        verdict: answer.verdict,
        quote: found ? quote : null,
        evidence: answer.evidence.trim(),
        question: answer.verdict === "unconfirmed" ? question : null,
      };
    });

    return {
      id: dimension.id,
      verdict: dimensionVerdict(tests.map((t) => t.verdict)),
      testsMet: tests.filter((t) => t.verdict === "yes").length,
      testsTotal: tests.length,
      tests,
    };
  });

  return {
    dimensions,
    aiNative: dimensions.every((d) => d.verdict === "meets"),
    testsMet: dimensions.reduce((n, d) => n + d.testsMet, 0),
    testsTotal: dimensions.reduce((n, d) => n + d.testsTotal, 0),
    quotesNotFound,
    builtWithAgents: shape.builtWithAgents,
    teamOfOne: shape.teamOfOne,
  };
}

/**
 * The tests a next move may be tied to: answered No or Unconfirmed, and not
 * open until hiring. No comes first.
 */
export function failingTests(scorecard: Scorecard): ScoredTest[] {
  const all = scorecard.dimensions.flatMap((d) => d.tests).filter((t) => t.verdict !== "yes" && !t.openUntilHiring);
  return [...all.filter((t) => t.verdict === "no"), ...all.filter((t) => t.verdict === "unconfirmed")];
}
