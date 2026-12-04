// GET /api/admin/metrics: the dashboard's overview, from the saved reports'
// codes and the usage events. Admin only. Reads the database this server is
// configured with: under `npm run dev:test`, the test project.

import { NextRequest } from "next/server";
import { countEvents, METRICS_COLUMNS, summarizeEvaluations, type MetricsRow } from "@/lib/metrics";
import { apiGuard } from "@/lib/security";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

/** The overview covers this many days. */
const PERIOD_DAYS = 90;
const MAX_REPORTS = 2_000;
const MAX_EVENTS = 20_000;

export async function GET(request: NextRequest) {
  const guard = await apiGuard(request, { rateLimitTier: "default", requireAuth: true, requiredRole: "admin" });
  if (!guard.allowed) return guard.response;

  if (!isSupabaseConfigured()) return Response.json({ database: false });

  const since = new Date(Date.now() - PERIOD_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const supabase = getSupabase();
  const [reports, events] = await Promise.all([
    supabase.from("evaluations").select(METRICS_COLUMNS).gte("created_at", since).order("created_at", { ascending: false }).limit(MAX_REPORTS),
    supabase.from("events").select("event_type").gte("created_at", since).limit(MAX_EVENTS),
  ]);
  if (reports.error || events.error) {
    console.error(`[admin/metrics] read failed (codes ${reports.error?.code ?? "none"}, ${events.error?.code ?? "none"})`);
    return Response.json({ error: "Could not read the records." }, { status: 500 });
  }

  const rows = (reports.data ?? []) as unknown as MetricsRow[];
  return Response.json({
    database: true,
    periodDays: PERIOD_DAYS,
    truncated: rows.length === MAX_REPORTS || (events.data?.length ?? 0) === MAX_EVENTS,
    metrics: summarizeEvaluations(rows),
    events: countEvents(events.data ?? []),
  });
}
