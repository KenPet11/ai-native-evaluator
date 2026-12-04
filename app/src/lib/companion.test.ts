import { describe, expect, it } from "vitest";
import { chapterNumber, parseChapter } from "./companion";

const CHAPTER = `# Chapter 6: The knowledge base

[🧭 Companion contents](README.md) | [🏠 Course home](../README.md) | [📘 Syllabus](../syllabus.md)

**Read this chapter to find out** where an AI system's knowledge should live.

![The three layers of a knowledge base.](images/06-layers.svg)

<img src="images/you-1.svg" width="22" height="22" alt="1"> **You to Your AI**

See [chapter 2](02-the-six-dimensions-of-ai-strategy.md) for the dimensions.

| Layer | Read when |
|---|---|
| Instructions | every turn |
`;

describe("chapterNumber", () => {
  it("reads the number from a chapter file name", () => {
    expect(chapterNumber("02-the-six-dimensions-of-ai-strategy.md")).toBe(2);
    expect(chapterNumber("20-glossary.md")).toBe(20);
  });

  it("ignores anything else", () => {
    for (const name of ["README.md", "00-draft.md", "2-short.md", "02-notes.txt", "02-Upper.md"]) {
      expect(chapterNumber(name), name).toBeNull();
    }
  });
});

describe("parseChapter", () => {
  const parsed = parseChapter("06-the-knowledge-base.md", CHAPTER)!;

  it("takes the chapter's number and heading", () => {
    expect(parsed.chapter).toBe(6);
    expect(parsed.title).toBe("Chapter 6: The knowledge base");
  });

  it("drops navigation, tags and link targets, and keeps figure descriptions and tables", () => {
    expect(parsed.text).not.toContain("Companion contents");
    expect(parsed.text).not.toContain("<img");
    expect(parsed.text).not.toContain(".md)");
    expect(parsed.text).toContain("(Figure: The three layers of a knowledge base.)");
    expect(parsed.text).toContain("See chapter 2 for the dimensions.");
    expect(parsed.text).toContain("| Instructions | every turn |");
  });

  it("returns null for a file that is not a chapter, or has no heading or text", () => {
    expect(parseChapter("README.md", CHAPTER)).toBeNull();
    expect(parseChapter("06-x.md", "No heading here, just a paragraph that runs on for a while.")).toBeNull();
    expect(parseChapter("06-x.md", "# Chapter 6: Empty\n")).toBeNull();
  });
});
