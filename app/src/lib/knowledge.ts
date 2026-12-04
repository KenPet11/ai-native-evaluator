/**
 * Knowledge base utilities: chunking, embedding, hybrid retrieval.
 *
 * The knowledge base grounds the evaluator's reports in the course
 * Companion's chapters (loaded by scripts/kb-load.ts), plus anything an
 * administrator uploads.
 */

import { getSupabase, isSupabaseConfigured } from "./supabase";
import { getEnv } from "./env";
import { EMBEDDING_MODEL } from "./models";

// ============================================================
// TYPES
// ============================================================

export interface ChunkWithMeta {
  content: string;
  chunkIndex: number;
  metadata: {
    sourceTitle: string;
    author?: string;
    publishedDate?: string;
    url?: string;
    /** The Companion chapter this text comes from. */
    chapter?: number;
    sectionHeading?: string;
  };
}

export interface RetrievedChunk {
  id: string;
  sourceId: string;
  content: string;
  chunkIndex: number;
  metadata: Record<string, unknown>;
  similarity: number;
  rrfScore: number;
}

export interface KnowledgeSource {
  id: string;
  title: string;
  source_type: "file" | "url";
  author: string | null;
  published_date: string | null;
  url: string | null;
  file_name: string | null;
  chapter: number | null;
  chunk_count: number;
  created_at: string;
}

// ============================================================
// CHUNKING
// ============================================================

const TARGET_CHUNK_SIZE = 500; // tokens (~2000 chars)
const CHUNK_OVERLAP = 150;     // tokens (~600 chars)
const CHARS_PER_TOKEN = 4;     // rough estimate

/**
 * Split a document into overlapping chunks, respecting paragraph/section
 * boundaries where possible. Each chunk gets source metadata prepended
 * so the LLM can cite properly.
 */
export function chunkDocument(
  text: string,
  metadata: {
    sourceTitle: string;
    author?: string;
    publishedDate?: string;
    url?: string;
    chapter?: number;
  }
): ChunkWithMeta[] {
  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];

  // Split on section boundaries (headings, double newlines)
  const sections = splitIntoSections(cleaned);
  const chunks: ChunkWithMeta[] = [];
  let chunkIndex = 0;

  for (const section of sections) {
    const sectionHeading = extractHeading(section);
    const sectionChunks = splitSectionIntoChunks(section);

    for (const chunkText of sectionChunks) {
      if (chunkText.trim().length < 50) continue; // skip tiny fragments

      chunks.push({
        content: chunkText.trim(),
        chunkIndex: chunkIndex++,
        metadata: {
          ...metadata,
          sectionHeading: sectionHeading || undefined,
        },
      });
    }
  }

  return chunks;
}

function splitIntoSections(text: string): string[] {
  // Split on markdown headings or multiple blank lines
  const parts = text.split(/(?=^#{1,3}\s)/m);
  if (parts.length > 1) return parts.filter((p) => p.trim().length > 0);

  // Fallback: split on double newlines (paragraphs)
  return text.split(/\n{3,}/).filter((p) => p.trim().length > 0);
}

function extractHeading(section: string): string | null {
  const match = section.match(/^#{1,3}\s+(.+)/m);
  return match ? match[1].trim() : null;
}

function splitSectionIntoChunks(section: string): string[] {
  const targetChars = TARGET_CHUNK_SIZE * CHARS_PER_TOKEN;
  const overlapChars = CHUNK_OVERLAP * CHARS_PER_TOKEN;

  if (section.length <= targetChars) return [section];

  const chunks: string[] = [];
  const paragraphs = section.split(/\n{2,}/);
  let current = "";

  for (const para of paragraphs) {
    if (current.length + para.length > targetChars && current.length > 0) {
      chunks.push(current);
      // Overlap: keep the last portion of the current chunk
      const overlapStart = Math.max(0, current.length - overlapChars);
      current = current.slice(overlapStart) + "\n\n" + para;
    } else {
      current += (current ? "\n\n" : "") + para;
    }
  }

  if (current.trim()) chunks.push(current);
  return chunks;
}

// ============================================================
// EMBEDDING
// ============================================================

/**
 * Embed text with OpenAI's embedding model (EMBEDDING_MODEL in lib/models.ts).
 * Batches up to 100 texts per API call.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const apiKey = getEnv().OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY not configured");

  const embeddings: number[][] = [];
  const batchSize = 100;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

    const response = await fetch("https://api.openai.com/v1/embeddings", {
      signal: controller.signal,
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: batch,
      }),
    });

    clearTimeout(timeout);

    if (!response.ok) {
      // The status and OpenAI's error code only: an error body can quote the
      // text sent, which at search time is built from a person's answers.
      const body = (await response.json().catch(() => null)) as { error?: { code?: unknown } } | null;
      const code = typeof body?.error?.code === "string" ? body.error.code.slice(0, 60) : "none";
      throw new Error(`OpenAI embedding failed: HTTP ${response.status} (code ${code})`);
    }

    const data = await response.json();
    for (const item of data.data) {
      embeddings.push(item.embedding);
    }
  }

  return embeddings;
}

// ============================================================
// INGESTION
// ============================================================

/**
 * Ingest a document: chunk it, embed all chunks, store in Supabase.
 * Returns the source ID.
 */
export async function ingestDocument(
  text: string,
  meta: {
    title: string;
    sourceType: "file" | "url";
    author?: string;
    publishedDate?: string;
    url?: string;
    fileName?: string;
    /** A Companion chapter's number. */
    chapter?: number;
  }
): Promise<{ sourceId: string; chunkCount: number }> {
  if (!isSupabaseConfigured()) throw new Error("Supabase not configured");

  const supabase = getSupabase();

  // 1. Chunk the document
  const chunks = chunkDocument(text, {
    sourceTitle: meta.title,
    author: meta.author,
    publishedDate: meta.publishedDate,
    url: meta.url,
    chapter: meta.chapter,
  });

  if (chunks.length === 0) throw new Error("No content could be extracted from the document");

  // 2. Embed all chunks
  const texts = chunks.map((c) => c.content);
  const embeddings = await embedTexts(texts);

  // 3. Create source record
  const { data: source, error: sourceError } = await supabase
    .from("knowledge_sources")
    .insert({
      title: meta.title,
      source_type: meta.sourceType,
      author: meta.author || null,
      published_date: meta.publishedDate || null,
      url: meta.url || null,
      file_name: meta.fileName || null,
      chapter: meta.chapter ?? null,
      chunk_count: chunks.length,
    })
    .select("id")
    .single();

  if (sourceError || !source) {
    throw new Error(`Failed to create source: ${sourceError?.message}`);
  }

  // 4. Insert chunks with embeddings (batch)
  const chunkRows = chunks.map((chunk, i) => ({
    source_id: source.id,
    content: chunk.content,
    chunk_index: chunk.chunkIndex,
    metadata: chunk.metadata,
    embedding: embeddings[i],
  }));

  // Insert in batches of 50 to avoid payload limits
  for (let i = 0; i < chunkRows.length; i += 50) {
    const batch = chunkRows.slice(i, i + 50);
    const { error: chunkError } = await supabase
      .from("knowledge_chunks")
      .insert(batch);

    if (chunkError) {
      // Clean up source on failure
      await supabase.from("knowledge_sources").delete().eq("id", source.id);
      throw new Error(`Failed to insert chunks: ${chunkError.message}`);
    }
  }

  return { sourceId: source.id, chunkCount: chunks.length };
}

// ============================================================
// RETRIEVAL: HYBRID SEARCH
// ============================================================

/**
 * Retrieve the most relevant knowledge chunks for an assessment context.
 * Uses hybrid search (vector + full-text) ranked by reciprocal rank fusion,
 * and keeps the top K.
 */
export async function retrieveKnowledge(
  query: string,
  options: {
    topK?: number;       // final number of chunks to return (default 10)
    candidateK?: number; // candidates the hybrid search ranks before the top K are kept (default 30)
  } = {}
): Promise<RetrievedChunk[]> {
  const { topK = 10, candidateK = 30 } = options;

  if (!isSupabaseConfigured()) return [];
  if (!query || !query.trim()) return [];

  // Cap query length to prevent oversized embedding/search calls
  const trimmedQuery = query.slice(0, 2000);

  const supabase = getSupabase();

  // 1. Embed the query
  const [queryEmbedding] = await embedTexts([trimmedQuery]);

  // 2. Hybrid search via RPC
  const { data: candidates, error } = await supabase.rpc(
    "hybrid_knowledge_search",
    {
      query_embedding: JSON.stringify(queryEmbedding),
      query_text: trimmedQuery,
      match_count: candidateK,
      vector_weight: 0.7,
      text_weight: 0.3,
    }
  );

  if (error) {
    // The code only: a database error message can quote the search text.
    console.error(`[knowledge] Hybrid search failed (code ${error.code ?? "none"})`);
    return [];
  }

  if (!candidates || candidates.length === 0) return [];

  const typedCandidates: RetrievedChunk[] = candidates.map(
    (c: Record<string, unknown>) => ({
      id: c.id as string,
      sourceId: c.source_id as string,
      content: c.content as string,
      chunkIndex: c.chunk_index as number,
      metadata: c.metadata as Record<string, unknown>,
      similarity: c.similarity as number,
      rrfScore: c.rrf_score as number,
    })
  );

  // 3. The hybrid search's own order (reciprocal rank fusion). A model
  // re-ranker ran here once; it was switched off in 2026-04 because the
  // report merges three targeted searches by this order anyway, and it cost
  // 3-6 s per report. It was removed in 2026-12.
  return typedCandidates.slice(0, topK);
}

// ============================================================
// FORMAT FOR PROMPT INJECTION
// ============================================================

/**
 * Format retrieved chunks into a markdown section suitable for injection
 * into the assessment prompt. Groups by source and includes citations.
 */
export function formatChunksForPrompt(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) return "";

  // Group chunks by source for cleaner presentation
  const bySource = new Map<string, { meta: Record<string, unknown>; texts: string[] }>();

  for (const chunk of chunks) {
    const sourceKey = (chunk.metadata?.sourceTitle as string) || "Unknown Source";
    if (!bySource.has(sourceKey)) {
      bySource.set(sourceKey, { meta: chunk.metadata, texts: [] });
    }
    bySource.get(sourceKey)!.texts.push(chunk.content);
  }

  const lines: string[] = ["### The course Companion (retrieved by relevance)"];
  lines.push(
    "Excerpts from the course's Companion, and any other source an administrator added. " +
    "Name the chapter when you draw on one."
  );
  lines.push("");

  for (const [sourceTitle, { meta, texts }] of bySource) {
    const author = meta?.author ? ` — ${meta.author}` : "";
    const date = meta?.publishedDate ? ` (${meta.publishedDate})` : "";
    lines.push(`**${sourceTitle}${author}${date}**`);
    for (const text of texts) {
      lines.push(text);
    }
    lines.push("");
  }

  return lines.join("\n");
}

// ============================================================
// SOURCE MANAGEMENT
// ============================================================

export async function listSources(): Promise<KnowledgeSource[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabase();

  const { data, error } = await supabase
    .from("knowledge_sources")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[knowledge] Failed to list sources:", error.message);
    return [];
  }

  return (data || []) as KnowledgeSource[];
}

export async function deleteSource(sourceId: string): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error("Supabase not configured");
  const supabase = getSupabase();

  // Chunks cascade-delete via FK
  const { error } = await supabase
    .from("knowledge_sources")
    .delete()
    .eq("id", sourceId);

  if (error) throw new Error(`Failed to delete source: ${error.message}`);
}
