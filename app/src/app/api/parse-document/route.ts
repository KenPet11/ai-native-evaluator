import { NextRequest, NextResponse } from "next/server";
import { apiGuard } from "@/lib/security";
import { getEnv } from "@/lib/env";
import { extractOfficeText } from "@/lib/office-text";
import { extractPdfText, PDF_UNREADABLE_MESSAGES, PdfUnreadableError } from "@/lib/pdf-text";
import { readPdfWithClaude } from "@/lib/pdf-ocr";
import { ModelRefusalError } from "@/lib/models";
import { LIMITS } from "@/lib/assessment-data";

export async function POST(request: NextRequest) {
  try {
    // Security: rate limit + auth + origin check
    const guard = await apiGuard(request, {
      rateLimitTier: "parseDocument",
      requireAuth: true,
    });
    if (!guard.allowed) return guard.response;

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "No file provided." },
        { status: 400 }
      );
    }

    // Validate file type
    const validTypes = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ];

    if (!validTypes.includes(file.type)) {
      return NextResponse.json(
        { error: "Unsupported file type. Please upload a PDF, DOCX, PPTX, or XLSX." },
        { status: 400 }
      );
    }

    // Validate size (10 MB max)
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File must be under 10 MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let extractedText = "";
    let extractionMethod: "pdfjs" | "pdfjs_ocr_fallback" | "officeparser" = "officeparser";
    // The scanned-PDF reader stopped before the end of the document.
    let ocrTruncated = false;

    if (file.type === "application/pdf") {
      // PDFs: extract full text using pdfjs-dist (no summarization, no LLM,
      // no information loss). Only fall back to Claude for scanned/image
      // PDFs where pdfjs-dist returns no extractable text.
      try {
        extractedText = await extractPdfText(buffer);
        extractionMethod = "pdfjs";
      } catch (pdfErr) {
        // A file pdfjs cannot open (not a PDF, damaged, locked) is one the
        // OCR model cannot read either: say why, and spend nothing on it.
        if (pdfErr instanceof PdfUnreadableError) {
          console.warn(`[parse-document] PDF unreadable: ${pdfErr.reason}`);
          return NextResponse.json(
            { error: PDF_UNREADABLE_MESSAGES[pdfErr.reason] },
            { status: 422 }
          );
        }
        console.warn("[parse-document] pdfjs-dist extraction failed, trying OCR fallback:", pdfErr);
      }

      // Fallback for scanned/image PDFs: Claude reads the pages as images
      // (lib/pdf-ocr.ts). This is NOT a summary: the prompt asks for the
      // complete text.
      if (!extractedText.trim()) {
        if (!getEnv().ANTHROPIC_API_KEY) {
          return NextResponse.json(
            { error: "This PDF appears to be scanned/image-based and requires OCR, but the API key is not configured." },
            { status: 422 }
          );
        }

        try {
          const reading = await readPdfWithClaude(buffer);
          extractedText = reading.text;
          ocrTruncated = reading.truncated;
        } catch (ocrErr) {
          if (ocrErr instanceof ModelRefusalError) {
            console.warn(`[parse-document] OCR fallback declined (category ${ocrErr.category ?? "none"})`);
            return NextResponse.json(
              { error: "This PDF has no text layer (it looks scanned), and the model declined to read it. Upload a version with selectable text, or paste the key sections instead." },
              { status: 422 }
            );
          }
          // Log the class and status only: the error body can echo the request.
          const status = (ocrErr as { status?: number }).status;
          console.error(
            `[parse-document] OCR fallback failed: ${ocrErr instanceof Error ? ocrErr.name : "unknown"}${status ? ` (status ${status})` : ""}`
          );
          return NextResponse.json(
            { error: "This PDF has no text layer (it looks scanned), and reading it as an image failed. Try again in a minute, upload a version with selectable text, or paste the key sections instead." },
            { status: 502 }
          );
        }

        extractionMethod = "pdfjs_ocr_fallback";
      }
    } else {
      // DOCX, PPTX, XLSX — use officeparser for full text extraction
      try {
        extractedText = await extractOfficeText(buffer);
      } catch (parseError) {
        console.error("officeparser error:", parseError);
        return NextResponse.json(
          { error: "Could not extract text from this file. The file may be corrupted or password-protected." },
          { status: 422 }
        );
      }
    }

    if (!extractedText || extractedText.trim().length === 0) {
      return NextResponse.json(
        {
          error: file.type === "application/pdf"
            ? "No readable text was found in this PDF. Upload a version with selectable text, or paste the key sections instead."
            : "No readable text was found in this file. If it holds scanned pages, save it as a PDF and upload that instead.",
        },
        { status: 422 }
      );
    }

    // Clean up excessive whitespace while preserving paragraph breaks
    extractedText = extractedText
      .replace(/[ \t]+/g, " ")        // collapse horizontal whitespace
      .replace(/\n{3,}/g, "\n\n")     // collapse triple+ newlines
      .trim();

    // Report extraction stats so the UI can show the user what was captured.
    // The UI should show the full text and let the user edit/trim for relevance.
    // Cut only at the limit /api/assess accepts (LIMITS.documentText), and say so.
    const totalChars = extractedText.length;
    const totalWords = extractedText.split(/\s+/).length;
    let truncated = ocrTruncated;
    if (ocrTruncated) {
      extractedText +=
        "\n\n[Document truncated: only the first part of this scanned PDF could be read. Consider pasting only the most relevant sections.]";
    }

    if (extractedText.length > LIMITS.documentText) {
      const note =
        `\n\n[Document truncated at the ${LIMITS.documentText.toLocaleString("en-US")} character limit. ` +
        `The full document was ${totalWords} words. Consider pasting only the most relevant sections.]`;
      extractedText = extractedText.slice(0, LIMITS.documentText - note.length) + note;
      truncated = true;
    }

    return NextResponse.json({
      summary: extractedText,
      metadata: {
        extractionMethod,
        totalChars,
        totalWords,
        truncated,
      },
    });
  } catch (error) {
    console.error("Document parsing error:", error);
    return NextResponse.json(
      { error: "Failed to process this file. Try a different format or continue without it." },
      { status: 500 }
    );
  }
}
