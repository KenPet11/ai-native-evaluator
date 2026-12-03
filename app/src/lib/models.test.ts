// Replies from the Claude models are read by block type, and a decline is
// never read as an answer.

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ModelRefusalError, replyText } from "./models";

describe("replyText", () => {
  it("joins the text blocks and skips thinking blocks, wherever they sit", () => {
    expect(
      replyText({
        stop_reason: "end_turn",
        content: [
          { type: "thinking", text: undefined },
          { type: "text", text: "Section 1. " },
          { type: "text", text: "Section 2." },
        ],
      })
    ).toBe("Section 1. Section 2.");
  });

  it("throws on a decline, with its category, even when part of a reply came back", () => {
    let caught: unknown;
    try {
      replyText({
        stop_reason: "refusal",
        stop_details: { category: "frontier_llm" },
        content: [{ type: "text", text: "A partial answer" }],
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ModelRefusalError);
    expect((caught as ModelRefusalError).category).toBe("frontier_llm");
    expect((caught as Error).message).not.toContain("partial");
  });

  it("throws on a decline with no category", () => {
    expect(() => replyText({ stop_reason: "refusal", stop_details: null, content: [] })).toThrow(ModelRefusalError);
  });
});

describe("model names", () => {
  // Every model is named in lib/models.ts, so a change is made in one place.

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return sourceFiles(full);
      return /\.(ts|tsx|mjs)$/.test(name) && !/\.test\.ts$/.test(name) ? [full] : [];
    });
  }

  it("appear in no other source file", () => {
    const root = path.resolve(import.meta.dirname, "..", "..");
    const offenders = [...sourceFiles(path.join(root, "src")), ...sourceFiles(path.join(root, "scripts"))]
      .map((file) => path.relative(root, file).split(path.sep).join("/"))
      .filter((file) => file !== "src/lib/models.ts")
      .filter((file) => /["'`](claude-[a-z]+-\d|gpt-\d|text-embedding-)/.test(readFileSync(path.join(root, file), "utf8")));
    expect(offenders).toEqual([]);
  });
});
