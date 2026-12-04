// GET /api/admin/test-runs: the test runner's recent runs (table test_runs).
// Admin only. Codes and counts: the rows hold nothing a model wrote.

import { NextRequest } from "next/server";
import { apiGuard } from "@/lib/security";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

const RECENT_RUNS = 50;

export async function GET(request: NextRequest) {
  const guard = await apiGuard(request, { rateLimitTier: "default", requireAuth: true, requiredRole: "admin" });
  if (!guard.allowed) return guard.response;

  if (!isSupabaseConfigured()) return Response.json({ database: false, runs: [] });

  const { data, error } = await getSupabase()
    .from("test_runs")
    .select(
      "id, case_id, case_name, run_batch_id, with_quality_check, status, error, dimension_verdicts, tests_met, tests_total, quotes_not_found, ai_native, expected_matched, expected_total, quality_passed, quality_total, agreement, judge_model, report_duration_ms, judge_duration_ms, total_duration_ms, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(RECENT_RUNS);
  if (error) {
    console.error(`[admin/test-runs] read failed (code ${error.code ?? "none"})`);
    return Response.json({ error: "Could not read the test runs." }, { status: 500 });
  }
  return Response.json({ database: true, runs: data ?? [] });
}
