// Reads a PDF with Claude: the full text, with charts and figures described.
// Used for PDFs that have no text layer (scanned pages), and for knowledge-base
// sources, whose figures often hold data the body text does not repeat.

import Anthropic from "@anthropic-ai/sdk";
import { FAST_EFFORT, FAST_MODEL, replyText } from "./models";

const READ_PDF_PROMPT =
  "Extract the complete content from this document. Reproduce all text faithfully and in full — do not summarize, condense, or omit sections. Preserve all specific numbers, names, dates, and details. Preserve structure using markdown formatting (headings, lists, tables). For any charts, graphs, figures, or visual data displays: describe what they show, including axis labels, data points, trends, and key takeaways. Present chart data as markdown tables where possible. Do not skip figures — the data they contain is often not repeated in the body text.";

/**
 * About 20,000 words, plus room for thinking: more than the 100,000 characters
 * an upload keeps, and short enough to finish inside a route's time limit. A
 * longer document is cut, and the result says so.
 */
export const READ_PDF_MAX_TOKENS = 32_000;

export type PdfReading = {
  text: string;
  /** The document was longer than one reply can hold; text holds the start. */
  truncated: boolean;
};

/**
 * Throws ModelRefusalError when the model declines, and the SDK's API errors
 * when the call fails. Streams, because a reply this long can outlast the
 * SDK's limit for a single response.
 */
export async function readPdfWithClaude(
  buffer: Buffer,
  options: { signal?: AbortSignal } = {}
): Promise<PdfReading> {
  const client = new Anthropic();
  const reply = await client.messages
    .stream(
      {
        model: FAST_MODEL,
        max_tokens: READ_PDF_MAX_TOKENS,
        output_config: { effort: FAST_EFFORT },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "document",
                source: { type: "base64", media_type: "application/pdf", data: buffer.toString("base64") },
              },
              { type: "text", text: READ_PDF_PROMPT },
            ],
          },
        ],
      },
      { signal: options.signal }
    )
    .finalMessage();
  return { text: replyText(reply), truncated: reply.stop_reason === "max_tokens" };
}
