// The messages /api/assess streams to the report page, and how they are
// written and read. Server and browser share this file so the two sides
// cannot drift apart.
//
// The response is a server-sent event stream that opens as soon as the
// request is accepted. "progress" marks the real start of each stage, so the
// waiting screen shows what the server is doing now. The report arrives
// whole, in "done".

import type { EvaluationReport } from "./report";

/** Stages of a run, in order. */
export const ASSESS_STAGES = ["scoring", "research", "writing"] as const;
export type AssessStage = (typeof ASSESS_STAGES)[number];

export type AssessStreamEvent =
  | { type: "progress"; stage: AssessStage }
  | {
      type: "done";
      report: EvaluationReport;
      /** The report's row in the database, for the quality check; null when runs are not recorded. */
      evaluationId: string | null;
    }
  | { type: "error"; message: string };

/** How long a full run takes, for the waiting screen. */
export const TYPICAL_RUN_TIME = "under a minute";

/** Sent while a stage produces no output, so idle connections are not dropped. */
export const SSE_KEEP_ALIVE = ": keep-alive\n\n";

export function encodeSseEvent(event: AssessStreamEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/**
 * Split received text into complete messages. Returns the messages found and
 * the unfinished remainder, which the caller passes back in with the next
 * chunk. Keep-alive comments and anything unreadable are skipped.
 */
export function parseSseChunk(buffer: string): { events: AssessStreamEvent[]; rest: string } {
  const blocks = buffer.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: AssessStreamEvent[] = [];
  for (const block of blocks) {
    if (!block.startsWith("data: ")) continue;
    try {
      const parsed: unknown = JSON.parse(block.slice(6));
      if (typeof parsed === "object" && parsed !== null && "type" in parsed) {
        events.push(parsed as AssessStreamEvent);
      }
    } catch {
      // Not a complete JSON message: skip it.
    }
  }
  return { events, rest };
}
