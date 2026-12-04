// The stream's messages read back whole, however the network splits them.

import { describe, expect, it } from "vitest";
import { SSE_KEEP_ALIVE, encodeSseEvent, parseSseChunk, type AssessStreamEvent } from "./assess-stream";

describe("parseSseChunk", () => {
  it("reads messages split anywhere, and skips keep-alives", () => {
    const events: AssessStreamEvent[] = [
      { type: "progress", stage: "scoring" },
      { type: "progress", stage: "research" },
      { type: "error", message: "The evaluation failed. Please try again." },
    ];
    const wire = encodeSseEvent(events[0]) + SSE_KEEP_ALIVE + encodeSseEvent(events[1]) + encodeSseEvent(events[2]);
    for (let cut = 1; cut < wire.length; cut += 7) {
      const first = parseSseChunk(wire.slice(0, cut));
      const second = parseSseChunk(first.rest + wire.slice(cut));
      expect([...first.events, ...second.events]).toEqual(events);
      expect(second.rest).toBe("");
    }
  });

  it("keeps an unfinished message for the next chunk", () => {
    const { events, rest } = parseSseChunk('data: {"type":"progress"');
    expect(events).toEqual([]);
    expect(rest).toBe('data: {"type":"progress"');
  });
});
