import { NextRequest } from "next/server";
import { apiGuard } from "@/lib/security";
import { getEnv } from "@/lib/env";
import { extractOfficeText } from "@/lib/office-text";
import {
  ingestDocument,
  listSources,
  deleteSource,
} from "@/lib/knowledge";
import { ModelRefusalError } from "@/lib/models";
import { readPdfWithClaude } from "@/lib/pdf-ocr";
import { KNOWLEDGE_UPLOADS_BUCKET } from "@/lib/supabase";

// Ingestion reads PDFs with Claude and embeds every chunk, which can take
// 2-4 min for a large document.
export const maxDuration = 300;

/**
 * GET /api/admin/knowledge — List all knowledge sources
 */
export async function GET(request: NextRequest) {
  try {
    const guard = await apiGuard(request, {
      rateLimitTier: "default",
      requireAuth: true,
      requiredRole: "admin",
    });
    if (!guard.allowed) return guard.response;

    const sources = await listSources();
    return Response.json({ sources });
  } catch (err) {
    console.error("[admin/knowledge] GET error:", err);
    return Response.json(
      { error: "Failed to list knowledge sources." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/knowledge — Ingest a new source (file upload or URL)
 *
 * For files: multipart form with "file", "title", "author", "publishedDate"
 * For URLs:  JSON body with "url", "title", "author", "publishedDate"
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await apiGuard(request, {
      rateLimitTier: "default",
      requireAuth: true,
      requiredRole: "admin",
    });
    if (!guard.allowed) return guard.response;

    const contentType = request.headers.get("content-type") || "";

    // Each handler is awaited so its errors reach the catch below and the
    // admin page gets a JSON error.
    if (contentType.includes("multipart/form-data")) {
      // Legacy: direct file upload (works for small files < 4.5MB)
      return await handleFileUpload(request);
    } else {
      // JSON body — could be a URL ingest or a storage-path ingest
      const body = await request.json();
      if (body.storagePath) {
        return await handleStorageIngest(body);
      } else if (body.pastedText) {
        return await handleTextIngest(body);
      } else {
        return await handleUrlIngest(body);
      }
    }
  } catch (err) {
    console.error("[admin/knowledge] POST error:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Ingestion failed." },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/knowledge — Delete a source and all its chunks
 * Body: { sourceId: string }
 */
export async function DELETE(request: NextRequest) {
  try {
    const guard = await apiGuard(request, {
      rateLimitTier: "default",
      requireAuth: true,
      requiredRole: "admin",
    });
    if (!guard.allowed) return guard.response;

    const { sourceId } = await request.json();
    if (!sourceId) {
      return Response.json({ error: "sourceId is required" }, { status: 400 });
    }

    // Validate UUID format to prevent injection
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(sourceId)) {
      return Response.json({ error: "Invalid sourceId format" }, { status: 400 });
    }

    await deleteSource(sourceId);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("[admin/knowledge] DELETE error:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Delete failed." },
      { status: 500 }
    );
  }
}

// ============================================================
// HANDLERS
// ============================================================

async function handleFileUpload(request: NextRequest) {
  const formData = await request.formData();
  const file = formData.get("file") as File | null;
  const title = (formData.get("title") as string) || "";
  const author = (formData.get("author") as string) || "";
  const publishedDate = (formData.get("publishedDate") as string) || "";

  if (!file) {
    return Response.json({ error: "No file provided." }, { status: 400 });
  }

  if (!title) {
    return Response.json({ error: "Title is required." }, { status: 400 });
  }

  // Validate file type
  const validTypes = [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "text/plain",
    "text/markdown",
  ];

  if (!validTypes.includes(file.type)) {
    return Response.json(
      { error: "Unsupported file type. Supported: PDF, DOCX, PPTX, XLSX, TXT, MD." },
      { status: 400 }
    );
  }

  if (file.size > 20 * 1024 * 1024) {
    return Response.json({ error: "File must be under 20 MB." }, { status: 400 });
  }

  // Extract text
  const buffer = Buffer.from(await file.arrayBuffer());
  let text = "";

  if (file.type === "application/pdf") {
    if (!getEnv().ANTHROPIC_API_KEY) {
      return Response.json({ error: "PDF processing requires ANTHROPIC_API_KEY." }, { status: 500 });
    }
    text = await readKnowledgePdf(buffer);
  } else if (file.type === "text/plain" || file.type === "text/markdown") {
    text = buffer.toString("utf-8");
  } else {
    text = await extractOfficeText(buffer);
  }

  if (!text.trim()) {
    return Response.json(
      { error: "Could not extract text from this file." },
      { status: 422 }
    );
  }

  const result = await ingestDocument(text, {
    title,
    sourceType: "file",
    author: author || undefined,
    publishedDate: publishedDate || undefined,
    fileName: file.name,
  });

  return Response.json({
    ok: true,
    sourceId: result.sourceId,
    chunkCount: result.chunkCount,
  });
}

async function handleStorageIngest(body: Record<string, string>) {
  const { storagePath, title, author, publishedDate, fileName } = body;

  if (!storagePath || !title) {
    return Response.json({ error: "storagePath and title are required." }, { status: 400 });
  }

  let step = "init";
  try {
    step = "download";
    const supabase = (await import("@/lib/supabase")).getSupabase();

    const { data: fileData, error: downloadError } = await supabase.storage
      .from(KNOWLEDGE_UPLOADS_BUCKET)
      .download(storagePath);

    if (downloadError || !fileData) {
      return Response.json(
        { error: `Download failed: ${downloadError?.message || "no data returned"}` },
        { status: 500 }
      );
    }

    step = "buffer";
    const buffer = Buffer.from(await fileData.arrayBuffer());
    const ext = (fileName || storagePath).split(".").pop()?.toLowerCase() || "";
    console.log(`[knowledge] Processing ${ext} file, ${buffer.length} bytes, path: ${storagePath}`);

    step = "extract";
    let text = "";

    if (ext === "pdf") {
      if (!getEnv().ANTHROPIC_API_KEY) {
        return Response.json({ error: "PDF processing requires ANTHROPIC_API_KEY." }, { status: 500 });
      }
      text = await readKnowledgePdf(buffer);
    } else if (ext === "txt" || ext === "md") {
      text = buffer.toString("utf-8");
    } else {
      text = await extractOfficeText(buffer);
    }

    if (!text.trim()) {
      return Response.json({ error: "Could not extract text from this file." }, { status: 422 });
    }

    console.log(`[knowledge] Extracted ${text.length} chars from ${ext} file`);

    step = "ingest";
    const result = await ingestDocument(text, {
      title,
      sourceType: "file",
      author: author || undefined,
      publishedDate: publishedDate || undefined,
      fileName: fileName || storagePath,
    });

    return Response.json({ ok: true, sourceId: result.sourceId, chunkCount: result.chunkCount });
  } catch (err) {
    console.error(`[knowledge] Storage ingest failed at step="${step}":`, err);
    return Response.json(
      { error: `Processing failed at ${step}: ${err instanceof Error ? err.message : "unknown error"}` },
      { status: 500 }
    );
  } finally {
    // The staged upload is removed whatever happened, a failed read
    // included, so nothing is left in storage. Awaited, so it runs before the
    // serverless instance can freeze; a fire-and-forget delete once left 49 MB
    // of orphaned uploads against the 1 GB free tier.
    if (step !== "init") await removeStagedUpload(storagePath);
  }
}

/** Deletes a staged upload. A failure is logged, never thrown: the ingest result stands. */
async function removeStagedUpload(storagePath: string) {
  try {
    const supabase = (await import("@/lib/supabase")).getSupabase();
    const { error } = await supabase.storage.from(KNOWLEDGE_UPLOADS_BUCKET).remove([storagePath]);
    if (error) {
      console.error(
        `[knowledge] Failed to clean up staged upload ${storagePath}: ${error.message}. ` +
          `The object is now orphaned and will count against the storage quota.`
      );
    }
  } catch (err) {
    console.error(`[knowledge] Failed to clean up staged upload ${storagePath}:`, err);
  }
}

async function handleTextIngest(body: Record<string, string>) {
  const { pastedText, title, author, publishedDate, url } = body;

  if (!pastedText || !title) {
    return Response.json({ error: "Text and title are required." }, { status: 400 });
  }

  if (pastedText.trim().length < 100) {
    return Response.json(
      { error: "Pasted text is too short — need at least 100 characters of content." },
      { status: 422 }
    );
  }

  const result = await ingestDocument(pastedText, {
    title,
    sourceType: url ? "url" : "file",
    author: author || undefined,
    publishedDate: publishedDate || undefined,
    url: url || undefined,
  });

  return Response.json({
    ok: true,
    sourceId: result.sourceId,
    chunkCount: result.chunkCount,
  });
}

async function handleUrlIngest(body: Record<string, string>) {
  const { url, title, author, publishedDate } = body;

  if (!url) {
    return Response.json({ error: "URL is required." }, { status: 400 });
  }

  if (!title) {
    return Response.json({ error: "Title is required." }, { status: 400 });
  }

  // SSRF protection: only allow HTTPS URLs, reject private/internal addresses
  let fetchUrl: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      return Response.json({ error: "Only HTTPS URLs are allowed." }, { status: 400 });
    }
    const host = parsed.hostname.toLowerCase();
    const blocked = [
      "localhost", "127.0.0.1", "::1", "0.0.0.0",
      "169.254.169.254", "metadata.google.internal",
    ];
    if (blocked.includes(host) || host.endsWith(".local") || host.endsWith(".internal")) {
      return Response.json({ error: "Internal/private URLs are not allowed." }, { status: 400 });
    }
    // Strip fragment (#...) — not sent in HTTP requests and can cause issues
    parsed.hash = "";
    fetchUrl = parsed.toString();
  } catch {
    return Response.json({ error: "Invalid URL format." }, { status: 400 });
  }

  // Fetch the URL content
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);

  let text = "";
  try {
    const response = await fetch(fetchUrl, {
      signal: controller.signal,
      headers: {
        // Use a realistic browser User-Agent — many government/academic sites
        // block or throttle requests with bot-like User-Agents
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,text/plain,application/pdf",
      },
    });

    if (!response.ok) {
      return Response.json(
        { error: `Failed to fetch URL: HTTP ${response.status}` },
        { status: 422 }
      );
    }

    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("application/pdf")) {
      const buffer = Buffer.from(await response.arrayBuffer());
      if (!getEnv().ANTHROPIC_API_KEY) {
        return Response.json({ error: "PDF processing requires ANTHROPIC_API_KEY." }, { status: 500 });
      }
      text = await readKnowledgePdf(buffer);
    } else {
      // HTML or plain text
      const html = await response.text();
      text = extractTextFromHtml(html);
    }
  } catch (fetchErr) {
    clearTimeout(timeout);
    if (fetchErr instanceof Error && fetchErr.name === "AbortError") {
      return Response.json(
        { error: "URL fetch timed out after 60 seconds. The site may be slow or blocking requests." },
        { status: 422 }
      );
    }
    throw fetchErr;
  } finally {
    clearTimeout(timeout);
  }

  if (!text.trim() || text.length < 100) {
    return Response.json(
      { error: "Could not extract meaningful content from this URL. The page may be behind a paywall or JavaScript-rendered." },
      { status: 422 }
    );
  }

  const result = await ingestDocument(text, {
    title,
    sourceType: "url",
    author: author || undefined,
    publishedDate: publishedDate || undefined,
    url,
  });

  return Response.json({
    ok: true,
    sourceId: result.sourceId,
    chunkCount: result.chunkCount,
  });
}

/**
 * Basic HTML-to-text extraction. Strips tags, scripts, styles,
 * navigation, and extracts the main article content.
 */
function extractTextFromHtml(html: string): string {
  // Remove scripts, styles, nav, header, footer
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "")
    .replace(/<header[\s\S]*?<\/header>/gi, "")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "")
    .replace(/<aside[\s\S]*?<\/aside>/gi, "");

  // Try to extract just the article/main content
  const articleMatch = text.match(/<article[\s\S]*?<\/article>/i)
    || text.match(/<main[\s\S]*?<\/main>/i);
  if (articleMatch) {
    text = articleMatch[0];
  }

  // Convert block elements to newlines
  text = text
    .replace(/<\/?(p|div|br|h[1-6]|li|tr|blockquote)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "") // strip remaining tags
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

/**
 * A knowledge-base PDF, read by Claude so that charts and figures are
 * described as well as the text (lib/pdf-ocr.ts). A document cut short is
 * refused rather than stored in part.
 */
async function readKnowledgePdf(buffer: Buffer): Promise<string> {
  let reading;
  try {
    reading = await readPdfWithClaude(buffer);
  } catch (err) {
    if (err instanceof ModelRefusalError) {
      throw new Error(
        `The model declined to read this PDF (category: ${err.category ?? "none"}). Paste its text instead.`
      );
    }
    throw err;
  }
  if (reading.truncated) {
    throw new Error(
      "This PDF is longer than one read can hold (about 20,000 words). Split it into parts and add each part as its own source."
    );
  }
  return reading.text;
}
