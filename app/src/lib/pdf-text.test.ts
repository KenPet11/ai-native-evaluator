import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractPdfText, PdfUnreadableError } from "./pdf-text";

async function reasonFor(buffer: Buffer): Promise<string | null> {
  try {
    await extractPdfText(buffer);
    return null;
  } catch (err) {
    return err instanceof PdfUnreadableError ? err.reason : `other: ${String(err)}`;
  }
}

afterEach(() => {
  vi.doUnmock("pdfjs-dist/legacy/build/pdf.mjs");
  vi.resetModules();
});

describe("extractPdfText", () => {
  it("returns the text layer of a PDF", async () => {
    const buffer = readFileSync(path.join(import.meta.dirname, "__fixtures__/sample.pdf"));
    expect(await extractPdfText(buffer)).toContain("PDF text layer works");
  });

  it("reads Chinese, Japanese and Korean text in fonts the file does not embed", async () => {
    // Made by __fixtures__/make-cjk-pdf.mjs. Without pdfjs's character maps
    // this came out empty and went to the paid OCR fallback.
    const buffer = readFileSync(path.join(import.meta.dirname, "__fixtures__/cjk-cid.pdf"));
    expect(await extractPdfText(buffer)).toBe("日本語の文書");
  });

  it("says a file that is not a PDF is not one", async () => {
    expect(await reasonFor(Buffer.from("PK\u0003\u0004 a zip file renamed to .pdf"))).toBe("not_pdf");
  });

  it("says a damaged or cut-off PDF is damaged", async () => {
    const sample = readFileSync(path.join(import.meta.dirname, "__fixtures__/sample.pdf"));
    expect(await reasonFor(Buffer.from("%PDF-1.4\nthis is not really a pdf"))).toBe("damaged");
    expect(await reasonFor(sample.subarray(0, 40))).toBe("damaged");
  });

  it("says a locked PDF is password-protected", async () => {
    vi.resetModules();
    vi.doMock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
      getDocument: () => ({
        promise: Promise.reject(Object.assign(new Error("No password given"), { name: "PasswordException" })),
      }),
    }));
    const { extractPdfText: extract, PdfUnreadableError: Unreadable } = await import("./pdf-text");
    await expect(extract(Buffer.from("%PDF-1.7\n..."))).rejects.toSatisfy(
      (err) => err instanceof Unreadable && err.reason === "password"
    );
  });
});
