// Loads the course Companion's chapters into the knowledge base.
//
//   npm run kb:load -- <companion folder>           into the project in .env.local
//   npm run kb:load -- <companion folder> --test    into the test project in .env.test.local
//
// <companion folder> is the companion/ folder of your own clone of the course
// repo. Each chapter file (01-introduction.md to 20-glossary.md) is cleaned,
// split into passages, embedded with OpenAI (well under a cent for all 20) and
// stored in Supabase. Running it again replaces each chapter instead of adding
// a second copy. It prints no key or other secret.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

/** OpenAI's list price for text-embedding-3-small, per million tokens, for the estimate. */
const EMBEDDING_DOLLARS_PER_MILLION_TOKENS = 0.02;
const CHARS_PER_TOKEN = 4;

const appDir = path.resolve(import.meta.dirname, "..");

function fail(message: string): never {
  console.error(`kb:load: ${message}`);
  process.exit(1);
}

function readEnv(file: string): Record<string, string> | null {
  const full = path.join(appDir, file);
  return existsSync(full) ? (parseEnv(readFileSync(full, "utf8")) as Record<string, string>) : null;
}

function projectRef(url: string | undefined): string | null {
  try {
    return new URL(url ?? "").hostname.split(".")[0];
  } catch {
    return null;
  }
}

const args = process.argv.slice(2);
const useTest = args.includes("--test");
const folder = args.find((arg) => !arg.startsWith("--"));
if (!folder) fail("name the Companion folder: npm run kb:load -- <path to your clone>/companion");
if (!existsSync(folder) || !statSync(folder).isDirectory()) fail(`no folder at ${folder}`);

// .env.local fills in what the shell has not set, as Next.js does.
const local = readEnv(".env.local") ?? {};
for (const [key, value] of Object.entries(local)) {
  if (process.env[key] === undefined) process.env[key] = value;
}
if (useTest) {
  const test = readEnv(".env.test.local");
  if (!test?.SUPABASE_URL || !test.SUPABASE_SERVICE_ROLE_KEY) {
    fail(".env.test.local needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }
  const testRef = projectRef(test.SUPABASE_URL);
  if (testRef && testRef === projectRef(local.SUPABASE_URL)) {
    fail(`.env.test.local and .env.local both name project ${testRef}. The test project must be a separate one.`);
  }
  process.env.SUPABASE_URL = test.SUPABASE_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = test.SUPABASE_SERVICE_ROLE_KEY;
}
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  fail("set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (README, Setting up).");
}
if (!process.env.OPENAI_API_KEY) fail("set OPENAI_API_KEY in .env.local: the passages are embedded with OpenAI.");

// Imported only now: the app reads its environment once, on first use.
const { chunkDocument, ingestDocument } = await import("../src/lib/knowledge");
const { getSupabase } = await import("../src/lib/supabase");
const { chapterNumber, parseChapter } = await import("../src/lib/companion");

const files = readdirSync(folder)
  .filter((file) => chapterNumber(file) !== null)
  .sort();
if (files.length === 0) fail(`no chapter files (like 02-the-six-dimensions-of-ai-strategy.md) in ${folder}`);

const supabase = getSupabase();
console.log(`kb:load: loading ${files.length} chapter files into project ${projectRef(process.env.SUPABASE_URL)}.`);

let loaded = 0;
let passages = 0;
let embeddedChars = 0;
for (const file of files) {
  const chapter = parseChapter(file, readFileSync(path.join(folder, file), "utf8"));
  if (!chapter) {
    console.warn(`  skipped ${file}: no heading or no text`);
    continue;
  }

  const { data: before, error: readError } = await supabase
    .from("knowledge_sources")
    .select("id")
    .eq("chapter", chapter.chapter);
  if (readError) {
    fail(`could not read knowledge_sources (code ${readError.code ?? "none"}). Run the migrations in supabase/migrations first.`);
  }

  const { sourceId, chunkCount } = await ingestDocument(chapter.text, {
    title: chapter.title,
    sourceType: "file",
    fileName: file,
    chapter: chapter.chapter,
  });

  // The new copy is in; only now is the old one removed, so a chapter is never missing.
  const oldIds = (before ?? []).map((row: { id: string }) => row.id).filter((id: string) => id !== sourceId);
  if (oldIds.length > 0) {
    const { error: deleteError } = await supabase.from("knowledge_sources").delete().in("id", oldIds);
    if (deleteError) fail(`loaded ${file} but could not remove its old copy (code ${deleteError.code ?? "none"}).`);
  }

  embeddedChars += chunkDocument(chapter.text, { sourceTitle: chapter.title, chapter: chapter.chapter }).reduce(
    (sum, chunk) => sum + chunk.content.length,
    0
  );
  loaded += 1;
  passages += chunkCount;
  console.log(`  ${chapter.title}: ${chunkCount} passages${oldIds.length > 0 ? ", replacing the old copy" : ""}`);
}

const tokens = Math.ceil(embeddedChars / CHARS_PER_TOKEN);
const dollars = (tokens / 1_000_000) * EMBEDDING_DOLLARS_PER_MILLION_TOKENS;
const cost = dollars < 0.0001 ? "under $0.0001" : `about $${dollars.toFixed(4)}`;
console.log(
  `kb:load: ${loaded} ${loaded === 1 ? "chapter" : "chapters"}, ${passages} passages. Embedding cost ${cost} (about ${tokens.toLocaleString("en-US")} tokens).`
);
