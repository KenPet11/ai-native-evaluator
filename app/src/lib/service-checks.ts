// Whether the services the app stores things in actually answer, for
// /api/health. A setting being present says nothing about whether the service
// behind it still exists: the rate-limit database was deleted while the health
// check went on reporting it as fine.
//
// Each probe is a cheap read with a short timeout. Results are kept for
// CACHE_MS, so the public health endpoint cannot be used to hammer them.

import { getUpstashRedis } from "./rate-limit";
import { getSupabase, isSupabaseConfigured } from "./supabase";

export type ServiceState = "reachable" | "unreachable" | "not configured";

export interface ServiceStates {
  /** Supabase: events, quality results, knowledge base. */
  database: ServiceState;
  /** Upstash Redis: rate-limit counters shared across server instances. */
  rate_limit_store: ServiceState;
}

export interface ServiceReport {
  states: ServiceStates;
  /** Companion chapters in the knowledge base (npm run kb:load), or null when the database did not answer. */
  knowledgeChapters: number | null;
}

export const PROBE_TIMEOUT_MS = 2000;
const CACHE_MS = 30_000;

let cached: { at: number; value: ServiceReport } | null = null;

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Reaches the database by counting the Companion chapters it holds. */
async function probeDatabase(): Promise<{ state: ServiceState; chapters: number | null }> {
  if (!isSupabaseConfigured()) return { state: "not configured", chapters: null };
  try {
    const { error, count } = await withTimeout(
      Promise.resolve(
        getSupabase()
          .from("knowledge_sources")
          .select("id", { count: "exact", head: true })
          .not("chapter", "is", null)
          .abortSignal(AbortSignal.timeout(PROBE_TIMEOUT_MS))
      ),
      PROBE_TIMEOUT_MS + 250
    );
    return error ? { state: "unreachable", chapters: null } : { state: "reachable", chapters: count ?? 0 };
  } catch {
    return { state: "unreachable", chapters: null };
  }
}

async function probeRateLimitStore(): Promise<ServiceState> {
  const redis = getUpstashRedis();
  if (!redis) return "not configured";
  try {
    const reply = await withTimeout(redis.ping(), PROBE_TIMEOUT_MS + 250);
    return reply === "PONG" ? "reachable" : "unreachable";
  } catch {
    return "unreachable";
  }
}

export async function checkServices(now = Date.now()): Promise<ServiceReport> {
  if (cached && now - cached.at < CACHE_MS) return cached.value;
  const [database, rate_limit_store] = await Promise.all([probeDatabase(), probeRateLimitStore()]);
  cached = {
    at: now,
    value: { states: { database: database.state, rate_limit_store }, knowledgeChapters: database.chapters },
  };
  return cached.value;
}
