// The course Companion's chapters, read from a student's own clone of the
// course for the knowledge base (scripts/kb-load.ts). The chapters' text is
// never part of this repo.

export interface CompanionChapter {
  chapter: number;
  /** The chapter's own heading, e.g. "Chapter 2: Six dimensions of AI strategy". */
  title: string;
  /** The chapter's text, cleaned for search: no navigation, images or link targets. */
  text: string;
}

/** Chapter files are named like 02-the-six-dimensions-of-ai-strategy.md. */
const CHAPTER_FILE = /^(\d{2})-[a-z0-9-]+\.md$/;

/** The chapter number a file name stands for, or null for any other file. */
export function chapterNumber(fileName: string): number | null {
  const match = CHAPTER_FILE.exec(fileName);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 && n <= 99 ? n : null;
}

/**
 * Read one chapter file. Returns null for a file that is not a chapter, or a
 * chapter with no heading or no text.
 */
export function parseChapter(fileName: string, markdown: string): CompanionChapter | null {
  const chapter = chapterNumber(fileName);
  if (chapter === null) return null;

  let text = markdown.replace(/\r\n/g, "\n");
  // Front matter, if any.
  text = text.replace(/^---\n[\s\S]*?\n---\n/, "");
  const heading = /^#\s+(.+)$/m.exec(text);
  if (!heading) return null;
  const title = heading[1].trim();

  const LINK = /\[([^\]]+)\]\([^)]*\)/g;
  text = text
    // Navigation lines: nothing but links, separated by "|".
    .split("\n")
    .filter((line) => !(/\]\(/.test(line) && line.replace(LINK, "").replace(/[|\s]/g, "") === ""))
    .join("\n")
    // HTML comments and tags (icons in diagrams' step lists).
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    // An image keeps its description, which says what the figure shows.
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt: string) => (alt.trim() ? `(Figure: ${alt.trim()})` : ""))
    // A link keeps its words.
    .replace(LINK, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // The heading alone is not a chapter.
  if (text.replace(heading[0], "").trim().length < 50) return null;
  return { chapter, title, text };
}
