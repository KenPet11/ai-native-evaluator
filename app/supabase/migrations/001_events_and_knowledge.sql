-- Events and the knowledge base.
--
--   events             anonymous usage events: counts, durations and error
--                      codes, never anything a founder wrote
--   knowledge_sources  documents in the knowledge base: the course Companion's
--                      chapters, and anything an administrator uploads
--   knowledge_chunks   their text, in pieces, with embeddings for search
--
-- Row level security is on for every table, with no policies: the browser's
-- public key can read and write nothing. Only the server's secret key, which
-- bypasses row level security, reaches these tables.

-- ============================================================
-- events
-- ============================================================

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  user_id uuid,                        -- nullable, reserved for future accounts
  event_type text not null,            -- 'assessment_started', 'report_completed', ...
  metadata jsonb,                      -- counts, durations, error codes only; no content
  ip_country text,                     -- country only, never the IP itself
  user_agent_family text,              -- 'Chrome', 'Safari'; no fingerprinting
  created_at timestamptz not null default now()
);

create index if not exists events_session_id_idx on public.events (session_id);
create index if not exists events_event_type_idx on public.events (event_type);
create index if not exists events_created_at_idx on public.events (created_at desc);

alter table public.events enable row level security;

-- ============================================================
-- knowledge base: hybrid search (vector similarity + full text)
-- ============================================================

-- pgvector, in Supabase's extensions schema rather than public.
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- Sources: metadata about uploaded documents and URLs
CREATE TABLE IF NOT EXISTS knowledge_sources (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title           text NOT NULL,
  source_type     text NOT NULL CHECK (source_type IN ('file', 'url')),
  author          text,
  published_date  text,                     -- ISO date or "2024" etc.
  url             text,
  file_name       text,
  chapter         integer CHECK (chapter BETWEEN 1 AND 99), -- a Companion chapter, loaded by npm run kb:load
  chunk_count     integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Chunks: embedded text segments with vector + full-text search support
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id       uuid NOT NULL REFERENCES knowledge_sources(id) ON DELETE CASCADE,
  content         text NOT NULL,
  chunk_index     integer NOT NULL,          -- position within source
  metadata        jsonb NOT NULL DEFAULT '{}', -- section heading, page number, etc.
  embedding       extensions.vector(1536),              -- text-embedding-3-small dimension
  tsv             tsvector,                  -- full-text search vector
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Indexes for fast retrieval
-- HNSW works correctly at any table size (unlike IVFFlat which needs training data)
CREATE INDEX IF NOT EXISTS idx_sources_chapter ON knowledge_sources(chapter);
CREATE INDEX IF NOT EXISTS idx_chunks_source_id ON knowledge_chunks(source_id);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding ON knowledge_chunks USING hnsw (embedding extensions.vector_cosine_ops) WITH (m = 16, ef_construction = 64);
CREATE INDEX IF NOT EXISTS idx_chunks_tsv ON knowledge_chunks USING gin (tsv);

-- Auto-populate tsvector on insert/update
CREATE OR REPLACE FUNCTION knowledge_chunks_tsv_trigger() RETURNS trigger
SET search_path = public, extensions
AS $$
BEGIN
  NEW.tsv := to_tsvector('english', NEW.content);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_knowledge_chunks_tsv ON knowledge_chunks;
CREATE TRIGGER trg_knowledge_chunks_tsv
  BEFORE INSERT OR UPDATE OF content ON knowledge_chunks
  FOR EACH ROW EXECUTE FUNCTION knowledge_chunks_tsv_trigger();

-- Hybrid search RPC: combines vector similarity and full-text search
-- using Reciprocal Rank Fusion (RRF). Returns top-K most relevant chunks.
-- Uses plainto_tsquery instead of websearch_to_tsquery to avoid crashes
-- on malformed query strings (unmatched quotes, stop-word-only queries).
CREATE OR REPLACE FUNCTION hybrid_knowledge_search(
  query_embedding extensions.vector(1536),
  query_text text,
  match_count integer DEFAULT 30,
  vector_weight float DEFAULT 0.7,
  text_weight float DEFAULT 0.3
)
RETURNS TABLE (
  id uuid,
  source_id uuid,
  content text,
  chunk_index integer,
  metadata jsonb,
  similarity float,
  rrf_score float
)
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  rrf_k constant integer := 60;  -- RRF constant
  safe_tsquery tsquery;
BEGIN
  -- Safely parse the text query; fall back to NULL on any error
  BEGIN
    safe_tsquery := plainto_tsquery('english', query_text);
  EXCEPTION WHEN OTHERS THEN
    safe_tsquery := NULL;
  END;

  RETURN QUERY
  WITH vector_results AS (
    SELECT
      kc.id,
      kc.source_id,
      kc.content,
      kc.chunk_index,
      kc.metadata,
      1 - (kc.embedding <=> query_embedding) AS sim,
      ROW_NUMBER() OVER (ORDER BY kc.embedding <=> query_embedding) AS rank
    FROM knowledge_chunks kc
    WHERE kc.embedding IS NOT NULL
    ORDER BY kc.embedding <=> query_embedding
    LIMIT match_count * 2
  ),
  text_results AS (
    SELECT
      kc.id,
      kc.source_id,
      kc.content,
      kc.chunk_index,
      kc.metadata,
      ts_rank_cd(kc.tsv, safe_tsquery) AS text_rank,
      ROW_NUMBER() OVER (ORDER BY ts_rank_cd(kc.tsv, safe_tsquery) DESC) AS rank
    FROM knowledge_chunks kc
    WHERE safe_tsquery IS NOT NULL
      AND kc.tsv @@ safe_tsquery
    ORDER BY text_rank DESC
    LIMIT match_count * 2
  ),
  combined AS (
    SELECT
      COALESCE(v.id, t.id) AS id,
      COALESCE(v.source_id, t.source_id) AS source_id,
      COALESCE(v.content, t.content) AS content,
      COALESCE(v.chunk_index, t.chunk_index) AS chunk_index,
      COALESCE(v.metadata, t.metadata) AS metadata,
      COALESCE(v.sim, 0) AS similarity,
      (vector_weight * (1.0 / (rrf_k + COALESCE(v.rank, match_count * 2 + 1))))
      + (text_weight * (1.0 / (rrf_k + COALESCE(t.rank, match_count * 2 + 1))))
      AS rrf_score
    FROM vector_results v
    FULL OUTER JOIN text_results t ON v.id = t.id
  )
  SELECT
    combined.id,
    combined.source_id,
    combined.content,
    combined.chunk_index,
    combined.metadata,
    combined.similarity,
    combined.rrf_score
  FROM combined
  ORDER BY combined.rrf_score DESC
  LIMIT match_count;
END;
$$;

alter table public.knowledge_sources enable row level security;
alter table public.knowledge_chunks enable row level security;

-- The private bucket admin knowledge-base uploads are staged in
-- (src/app/api/admin/knowledge). The spelling is the one the code uses.
insert into storage.buckets (id, name, public)
values ('knowlege-uploads', 'knowlege-uploads', false)
on conflict (id) do nothing;
