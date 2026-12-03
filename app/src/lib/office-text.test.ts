import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractOfficeText } from "./office-text";

describe("extractOfficeText", () => {
  it("returns the words in a Word document, not [object Object]", async () => {
    const buffer = readFileSync(path.join(import.meta.dirname, "__fixtures__/sample.docx"));
    const text = await extractOfficeText(buffer);
    expect(text).toContain("the board approved an AI pilot in finance");
    expect(text).not.toContain("[object Object]");
  });
});
