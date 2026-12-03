// Text-layer extraction for PDF uploads with pdfjs-dist: the full text, no
// summarizing and no model call. Returns "" for scanned or image-only PDFs,
// which the caller sends to the OCR fallback. Covered by pdf-text.test.ts.
//
// A file pdfjs cannot open at all throws PdfUnreadableError. The caller tells
// the person why instead of sending the file to the paid OCR fallback, which
// cannot read a damaged or locked file either.

import path from "node:path";

export type PdfUnreadableReason = "not_pdf" | "damaged" | "password";

export class PdfUnreadableError extends Error {
  constructor(readonly reason: PdfUnreadableReason) {
    super(`PDF unreadable: ${reason}`);
    this.name = "PdfUnreadableError";
  }
}

/** The message shown to the person for each reason. */
export const PDF_UNREADABLE_MESSAGES: Record<PdfUnreadableReason, string> = {
  not_pdf: "This file is not a PDF, although its name says it is. Save it as a PDF again, or upload the original Word, PowerPoint or Excel file.",
  damaged: "This PDF could not be opened: the file looks damaged or incomplete. Save or download it again and re-upload it, or paste the key sections instead.",
  password: "This PDF is password-protected. Upload a copy without the password, or paste the key sections instead.",
};

// The data files pdfjs-dist ships for fonts a PDF does not embed. Without the
// character maps, text in Chinese, Japanese or Korean fonts of that kind comes
// out empty and the file goes to the paid OCR fallback. next.config.ts copies
// both folders into the deployed function (outputFileTracingIncludes).
// pdfjs wants each folder with a trailing "/", and reads it with fs, which
// takes "/" on Windows too.
const pdfjsFolder = (name: string) =>
  `${path.join(process.cwd(), "node_modules", "pdfjs-dist", name).split(path.sep).join("/")}/`;
const PDFJS_DATA = {
  cMapUrl: pdfjsFolder("cmaps"),
  cMapPacked: true,
  standardFontDataUrl: pdfjsFolder("standard_fonts"),
};

// pdfjs's own names for a file it cannot open.
const DAMAGED = new Set(["InvalidPDFException", "MissingPDFException", "FormatError"]);

export async function extractPdfText(buffer: Buffer): Promise<string> {
  // Every PDF starts with %PDF- (a few tools put up to 1 KB of junk first).
  if (!buffer.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
    throw new PdfUnreadableError("not_pdf");
  }

  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  let doc;
  try {
    doc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer), ...PDFJS_DATA }).promise;
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "PasswordException") throw new PdfUnreadableError("password");
    if (DAMAGED.has(name)) throw new PdfUnreadableError("damaged");
    throw err;
  }

  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ("str" in item ? (item as { str: string }).str : ""))
      .join(" ");
    if (pageText.trim()) pages.push(pageText);
  }
  return pages.join("\n\n");
}
