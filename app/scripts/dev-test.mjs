#!/usr/bin/env node
// Runs `next dev` against a Supabase test project instead of the database in
// .env.local, and records runs there, so a test on your computer exercises the
// same writes a deployment makes without touching real rows.
//
//   npm run dev:test              (any `next dev` options may follow: -- -p 3001)
//
// Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.test.local (git
// ignores it). Everything else still comes from .env.local. It refuses to
// start when the test file names the same project as .env.local, so the
// recording switch can never point at a live database.

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readEnvFile(file) {
  const values = {};
  if (!existsSync(file)) return null;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    values[match[1]] = value;
  }
  return values;
}

function projectRef(url) {
  try {
    return new URL(url).hostname.split(".")[0];
  } catch {
    return null;
  }
}

function fail(message) {
  console.error(`dev:test: ${message}`);
  process.exit(1);
}

const testEnv = readEnvFile(path.join(appDir, ".env.test.local"));
if (!testEnv) fail("no .env.test.local. Put your test project's SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in it.");
const testRef = projectRef(testEnv.SUPABASE_URL);
if (!testRef || !testEnv.SUPABASE_SERVICE_ROLE_KEY) {
  fail(".env.test.local needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
}
const mainRef = projectRef(readEnvFile(path.join(appDir, ".env.local"))?.SUPABASE_URL);
if (mainRef && mainRef === testRef) {
  fail(`.env.test.local and .env.local both name project ${testRef}. The test project must be a separate one.`);
}

// Values set here win over .env.local: Next.js never overrides a variable
// that is already in the environment.
const env = {
  ...process.env,
  SUPABASE_URL: testEnv.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: testEnv.SUPABASE_SERVICE_ROLE_KEY,
  RECORD_RUNS_OUTSIDE_PRODUCTION: "1",
};
console.log(`dev:test: database is test project ${testRef}; runs are recorded there.`);

const nextBin = createRequire(path.join(appDir, "package.json")).resolve("next/dist/bin/next");
const child = spawn(process.execPath, [nextBin, "dev", ...process.argv.slice(2)], {
  cwd: appDir,
  env,
  stdio: "inherit",
});
child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
