-- Results: one row per report, and one per test-runner run.
--
--   evaluations  each report's verdicts and the quality check's results
--   test_runs    the admin test runner's runs of the fictional ventures
--
-- No text a founder wrote, and no text a model wrote, is ever stored here:
-- no venture name, answers, quotes, evidence, questions or report. The JSON
-- columns hold short codes only (test ids mapped to "yes", "pass" and the
-- like), and a check on each enforces that, so a code change cannot quietly
-- start saving words.
--
-- Row level security is on with no policies, as in 001: only the server's
-- secret key reaches these tables.

-- True when every key and value of a flat JSON object is a short code from
-- the allowed list. Used by the checks below.
create or replace function public.only_codes(doc jsonb, allowed text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(doc) = 'object'
    and not exists (
      select 1
      from jsonb_each(doc) as e(key, value)
      where length(e.key) > 16
        or jsonb_typeof(e.value) <> 'string'
        or not ((e.value #>> '{}') = any (allowed))
    );
$$;

-- ============================================================
-- evaluations
-- ============================================================

create table if not exists public.evaluations (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,             -- the browser's random ID, as in events
  is_admin_run boolean not null default false,

  -- Which tests applied (W1+3 for built with agents; P2 and P4 open for a team of one)
  built_with_agents boolean not null,
  team_of_one boolean not null,

  -- The evaluator's answers, set by code from the model's structured answers
  test_verdicts jsonb not null           -- { "D1": "yes", "D2": "unconfirmed", ... }
    check (public.only_codes(test_verdicts, array['yes', 'no', 'unconfirmed'])),
  founder_reads jsonb not null           -- { "D1": "yes", "D2": "not_sure", ... } (unanswered left out)
    check (public.only_codes(founder_reads, array['yes', 'no', 'not_sure'])),
  dimension_verdicts jsonb not null      -- { "data": "falls_short", ... }
    check (public.only_codes(dimension_verdicts, array['meets', 'falls_short', 'unconfirmed'])),
  tests_met int not null check (tests_met >= 0),
  tests_total int not null check (tests_total >= tests_met),
  quotes_not_found int not null default 0 check (quotes_not_found >= 0), -- Yes answers made Unconfirmed: quote not in the founder's text
  ai_native boolean not null,            -- all six dimensions meet the standard
  report_cut_short boolean not null default false,

  -- How it was made
  models jsonb not null                  -- { "tests": "claude-sonnet-5-5", "report": ..., "small": ... }
    check (jsonb_typeof(models) = 'object'),
  prompt_versions jsonb not null         -- short fingerprints of each prompt
    check (jsonb_typeof(prompt_versions) = 'object'),
  web_searches int not null default 0 check (web_searches >= 0),
  chapter_passages int not null default 0 check (chapter_passages >= 0),
  duration_ms int not null check (duration_ms >= 0),

  -- The quality check, filled in when it finishes (null until then)
  quality_checks jsonb                   -- { "Q1": "pass", "Q2": "fail", ... }
    check (quality_checks is null or public.only_codes(quality_checks, array['pass', 'fail'])),
  quality_passed int check (quality_passed >= 0),
  quality_total int check (quality_total >= quality_passed),
  judge_test_verdicts jsonb              -- the check's own answer to each test
    check (judge_test_verdicts is null or public.only_codes(judge_test_verdicts, array['yes', 'no', 'unconfirmed'])),
  agreement real check (agreement between 0 and 1), -- share of tests where it gave the evaluator's answer
  judge_model text,
  judge_prompt_version text,
  judge_duration_ms int check (judge_duration_ms >= 0),
  judged_at timestamptz,

  created_at timestamptz not null default now()
);

create index if not exists evaluations_created_at_idx on public.evaluations (created_at desc);
create index if not exists evaluations_session_id_idx on public.evaluations (session_id);

alter table public.evaluations enable row level security;

-- ============================================================
-- test_runs
-- ============================================================

create table if not exists public.test_runs (
  id uuid primary key default gen_random_uuid(),
  case_id text not null,                 -- a fictional venture in src/lib/test-cases
  case_name text not null,
  run_batch_id text,                     -- groups the runs of one "Run all"
  with_quality_check boolean not null,
  status text not null check (status in ('success', 'error')),
  error text check (length(error) <= 200), -- what failed, never a model's or founder's words

  test_verdicts jsonb
    check (test_verdicts is null or public.only_codes(test_verdicts, array['yes', 'no', 'unconfirmed'])),
  dimension_verdicts jsonb
    check (dimension_verdicts is null or public.only_codes(dimension_verdicts, array['meets', 'falls_short', 'unconfirmed'])),
  tests_met int,
  tests_total int,
  quotes_not_found int,
  ai_native boolean,
  expected_matched int,                  -- dimensions whose verdict is the one the case expects
  expected_total int,

  quality_checks jsonb
    check (quality_checks is null or public.only_codes(quality_checks, array['pass', 'fail'])),
  quality_passed int,
  quality_total int,
  agreement real check (agreement between 0 and 1),

  models jsonb check (models is null or jsonb_typeof(models) = 'object'),
  judge_model text,
  report_duration_ms int,
  judge_duration_ms int,
  total_duration_ms int not null,

  created_at timestamptz not null default now()
);

create index if not exists test_runs_case_id_idx on public.test_runs (case_id);
create index if not exists test_runs_created_at_idx on public.test_runs (created_at desc);
create index if not exists test_runs_run_batch_id_idx on public.test_runs (run_batch_id);

alter table public.test_runs enable row level security;
