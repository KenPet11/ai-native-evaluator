// The database schema keeps its privacy promises: every table is closed to the
// browser's key, and the results tables cannot hold words.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { KNOWLEDGE_UPLOADS_BUCKET } from "./supabase";

const dir = path.resolve(import.meta.dirname, "..", "..", "supabase", "migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sql = files.map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");

const tables = [...sql.matchAll(/create table if not exists (?:public\.)?(\w+)/gi)].map((m) => m[1]);

describe("the migrations", () => {
  it("are numbered in order from 001", () => {
    expect(files.map((f) => f.slice(0, 3))).toEqual(files.map((_, i) => String(i + 1).padStart(3, "0")));
  });

  it("turn on row level security for every table, and add no policy", () => {
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(sql, table).toMatch(new RegExp(String.raw`alter table (public\.)?${table} enable row level security`, "i"));
    }
    expect(sql).not.toMatch(/create policy/i);
  });

  it("keep every results column that holds JSON to short codes", () => {
    for (const table of ["evaluations", "test_runs"]) {
      const body = new RegExp(String.raw`create table if not exists public\.${table} \(([\s\S]*?)\r?\n\);`, "i").exec(sql)?.[1];
      expect(body, table).toBeTruthy();
      const jsonColumns = [...body!.matchAll(/^\s+(\w+) jsonb/gm)].map((m) => m[1]);
      for (const column of jsonColumns.filter((c) => c !== "models" && c !== "prompt_versions")) {
        expect(body, `${table}.${column}`).toMatch(new RegExp(String.raw`public\.only_codes\(${column},`));
      }
      // No free-text column but the short error line.
      const textColumns = [...body!.matchAll(/^\s+(\w+) text\b/gm)].map((m) => m[1]);
      expect(textColumns.sort(), table).toEqual(
        table === "evaluations"
          ? ["judge_model", "judge_prompt_version", "session_id"]
          : ["case_id", "case_name", "error", "judge_model", "run_batch_id", "status"]
      );
    }
  });

  it("create the private upload bucket under the name the code uses", () => {
    const values = /insert into storage[.]buckets [(]id, name, public[)][^;]*values [(]([^)]*)[)]/i.exec(sql)?.[1];
    expect(values).toBe(`'${KNOWLEDGE_UPLOADS_BUCKET}', '${KNOWLEDGE_UPLOADS_BUCKET}', false`);
  });
});
