#!/usr/bin/env node
//
// Supabase backup / restore.
//
//   node scripts/backup-supabase.mjs            # back up every table to backups/<timestamp>/
//   node scripts/backup-supabase.mjs --restore backups/2026-08-25T1730
//   node scripts/backup-supabase.mjs --restore backups/2026-08-25T1730 --dry-run
//
// Why this exists: a Supabase project on the free plan pauses after a week
// idle and has no daily backups. knowledge_chunks holds paid-for OpenAI
// embeddings, which cost money to make again.
//
// Privacy note: these tables hold no founder's answers by design (see
// supabase/migrations/). The backup is anonymous structured data and the
// knowledge base's text. It is still written to a gitignored directory and
// should not be committed.
//
// No new dependencies: uses @supabase/supabase-js, already in package.json.

import { createClient } from "@supabase/supabase-js";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  statSync,
  existsSync,
} from "node:fs";
import { join, dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, "..");

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

// Order matters for restore: knowledge_sources must exist before
// knowledge_chunks, which references it with an ON DELETE CASCADE foreign key.
const TABLES = [
  { name: "events", orderBy: "created_at" },
  { name: "evaluations", orderBy: "created_at" },
  { name: "test_runs", orderBy: "created_at" },
  { name: "knowledge_sources", orderBy: "created_at" },
  {
    name: "knowledge_chunks",
    orderBy: "created_at",
    // `tsv` is derived from `content` by a BEFORE INSERT trigger. Backing it
    // up would bloat the file and fight the trigger on restore.
    // `embedding` IS kept — regenerating it costs real OpenAI spend.
    exclude: ["tsv"],
  },
];

const PAGE_SIZE = 1000; // Supabase caps a single select at 1000 rows.
const INSERT_BATCH = 500;
const STORAGE_PAGE = 100;

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
//
// Database tables are only half the picture. Knowledge-base uploads are
// staged in a Supabase Storage bucket ("knowlege-uploads" — the typo is baked
// into the bucket name and matches all three call sites in
// src/app/api/admin/knowledge/) before the text is extracted into
// knowledge_chunks.
//
// The bucket is meant to be transient: the ingestion route deletes each
// object once extraction succeeds. In practice cleanup has leaked, so
// whatever is sitting there is a mix of in-flight uploads and orphans — and
// an orphan may be the only remaining copy of a source PDF. Cheap to capture,
// expensive to discover you didn't.
//
// Object names are UUIDs; the original filenames live in
// knowledge_sources.file_name, which the table backup already captures.

/** Recursively list every object under `prefix` in a bucket. */
async function listObjects(supabase, bucket, prefix = "") {
  const found = [];
  for (let offset = 0; ; offset += STORAGE_PAGE) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .list(prefix, { limit: STORAGE_PAGE, offset });

    if (error) throw new Error(`storage list ${bucket}/${prefix}: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const entry of data) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      // Supabase represents folders as entries with a null id.
      if (entry.id === null) {
        found.push(...(await listObjects(supabase, bucket, path)));
      } else {
        found.push({ path, size: entry.metadata?.size ?? 0 });
      }
    }

    if (data.length < STORAGE_PAGE) break;
  }
  return found;
}

async function backupStorage(supabase, outDir, manifest) {
  const { data: buckets, error } = await supabase.storage.listBuckets();
  if (error) {
    console.log(`  storage             SKIPPED (${error.message})`);
    manifest.storage = { skipped: error.message };
    return 0;
  }
  if (!buckets || buckets.length === 0) {
    console.log("  storage             no buckets");
    manifest.storage = {};
    return 0;
  }

  manifest.storage = {};
  let totalBytes = 0;

  for (const bucket of buckets) {
    const objects = await listObjects(supabase, bucket.name);
    manifest.storage[bucket.name] = {
      public: bucket.public,
      objects: objects.length,
      bytes: 0,
    };

    let bucketBytes = 0;
    for (const obj of objects) {
      const { data, error: dlError } = await supabase.storage
        .from(bucket.name)
        .download(obj.path);

      if (dlError) throw new Error(`storage download ${bucket.name}/${obj.path}: ${dlError.message}`);

      const dest = join(outDir, "storage", bucket.name, obj.path);
      mkdirSync(dirname(dest), { recursive: true });
      const buf = Buffer.from(await data.arrayBuffer());
      writeFileSync(dest, buf);
      bucketBytes += buf.length;
    }

    manifest.storage[bucket.name].bytes = bucketBytes;
    totalBytes += bucketBytes;
    console.log(
      `  ${bucket.name.padEnd(20)}${String(objects.length).padStart(6)} files  ` +
        `${(bucketBytes / 1048576).toFixed(1)} MB`
    );
  }

  return totalBytes;
}

async function restoreStorage(supabase, absDir, dryRun) {
  const storageDir = join(absDir, "storage");
  if (!existsSync(storageDir)) {
    console.log("  storage             SKIPPED (not in backup)");
    return;
  }

  const { data: existing } = await supabase.storage.listBuckets();
  const existingNames = new Set((existing ?? []).map((b) => b.name));

  for (const bucketName of readdirSync(storageDir)) {
    const bucketDir = join(storageDir, bucketName);
    if (!statSync(bucketDir).isDirectory()) continue;

    // Collect every file under the bucket directory, preserving subpaths.
    const files = [];
    const walk = (dir) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else files.push(full);
      }
    };
    walk(bucketDir);

    if (dryRun) {
      console.log(
        `  ${bucketName.padEnd(20)}${String(files.length).padStart(6)} files would be uploaded`
      );
      continue;
    }

    // Buckets are not recreated by the SQL migrations, so a restore into a
    // fresh project has to create it. Private by default — this bucket holds
    // source documents and was never public.
    if (!existingNames.has(bucketName)) {
      const { error } = await supabase.storage.createBucket(bucketName, { public: false });
      if (error && !/already exists/i.test(error.message)) {
        throw new Error(`create bucket ${bucketName}: ${error.message}`);
      }
    }

    for (const file of files) {
      const objectPath = relative(bucketDir, file).split(/[\\/]/).join("/");
      const { error } = await supabase.storage
        .from(bucketName)
        .upload(objectPath, readFileSync(file), { upsert: true });
      if (error) throw new Error(`upload ${bucketName}/${objectPath}: ${error.message}`);
    }

    console.log(`  ${bucketName.padEnd(20)}${String(files.length).padStart(6)} files restored`);
  }
}

// ---------------------------------------------------------------------------
// Env
// ---------------------------------------------------------------------------

/**
 * Minimal .env.local parser. Deliberately not using a dotenv dependency —
 * this script must keep working even mid-rework when node_modules churns.
 */
function loadEnvLocal() {
  const path = join(APP_ROOT, ".env.local");
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return {};
  }
  const out = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function getClient() {
  const fileEnv = loadEnvLocal();
  // Real environment wins, so you can point the script at another project
  // without editing .env.local.
  const url = process.env.SUPABASE_URL || fileEnv.SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || fileEnv.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    console.error(
      "ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set,\n" +
        "either in the environment or in app/.env.local."
    );
    process.exit(1);
  }

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------

async function fetchAll(supabase, table) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table.name)
      .select("*")
      .order(table.orderBy, { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      // A table that doesn't exist yet is not a failure — the migration may
      // simply not have been applied to this project.
      if (/does not exist|schema cache/i.test(error.message)) {
        return { rows: null, skipped: error.message };
      }
      throw new Error(`${table.name}: ${error.message}`);
    }

    if (!data || data.length === 0) break;

    for (const row of data) {
      if (table.exclude) {
        for (const col of table.exclude) delete row[col];
      }
      rows.push(row);
    }

    if (data.length < PAGE_SIZE) break;
  }
  return { rows, skipped: null };
}

async function backup() {
  const supabase = getClient();

  // Filesystem-safe ISO timestamp: 2026-08-25T1730
  const stamp = new Date().toISOString().replace(/:/g, "").slice(0, 15);
  const outDir = join(APP_ROOT, "..", "backups", stamp);
  mkdirSync(outDir, { recursive: true });

  console.log(`Backing up to ${outDir}\n`);

  const manifest = { created_at: new Date().toISOString(), tables: {} };
  let grandTotal = 0;

  for (const table of TABLES) {
    process.stdout.write(`  ${table.name.padEnd(20)}`);
    const { rows, skipped } = await fetchAll(supabase, table);

    if (rows === null) {
      console.log("SKIPPED (table not found)");
      manifest.tables[table.name] = { skipped };
      continue;
    }

    writeFileSync(
      join(outDir, `${table.name}.json`),
      JSON.stringify(rows, null, 2),
      "utf8"
    );

    manifest.tables[table.name] = { rows: rows.length };
    grandTotal += rows.length;
    console.log(`${String(rows.length).padStart(6)} rows`);
  }

  console.log("");
  const storageBytes = await backupStorage(supabase, outDir, manifest);

  writeFileSync(
    join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );

  console.log(
    `\nDone — ${grandTotal} rows and ${(storageBytes / 1048576).toFixed(1)} MB of storage.`
  );
  console.log(`Restore with:\n  node scripts/backup-supabase.mjs --restore backups/${stamp}`);

  if (grandTotal === 0) {
    console.log(
      "\nNOTE: every table came back empty. If you expected data, the most\n" +
        "likely cause is a paused Supabase project — restore it in the\n" +
        "dashboard and run this again."
    );
  }
}

// ---------------------------------------------------------------------------
// Restore
// ---------------------------------------------------------------------------

async function restore(dir, dryRun) {
  const supabase = getClient();
  const absDir = resolve(process.cwd(), dir);

  let available;
  try {
    available = readdirSync(absDir);
  } catch {
    console.error(`ERROR: cannot read backup directory: ${absDir}`);
    process.exit(1);
  }

  console.log(
    `${dryRun ? "DRY RUN — " : ""}Restoring from ${absDir}\n`
  );

  for (const table of TABLES) {
    const file = `${table.name}.json`;
    if (!available.includes(file)) {
      console.log(`  ${table.name.padEnd(20)}SKIPPED (not in backup)`);
      continue;
    }

    const rows = JSON.parse(readFileSync(join(absDir, file), "utf8"));
    if (rows.length === 0) {
      console.log(`  ${table.name.padEnd(20)}     0 rows`);
      continue;
    }

    if (dryRun) {
      console.log(`  ${table.name.padEnd(20)}${String(rows.length).padStart(6)} rows would be upserted`);
      continue;
    }

    let done = 0;
    for (let i = 0; i < rows.length; i += INSERT_BATCH) {
      const batch = rows.slice(i, i + INSERT_BATCH);
      // Upsert on primary key so re-running is idempotent rather than
      // duplicating or erroring on existing rows.
      const { error } = await supabase
        .from(table.name)
        .upsert(batch, { onConflict: "id" });

      if (error) {
        throw new Error(`${table.name} (rows ${i}-${i + batch.length}): ${error.message}`);
      }
      done += batch.length;
    }
    console.log(`  ${table.name.padEnd(20)}${String(done).padStart(6)} rows restored`);
  }

  console.log("");
  await restoreStorage(supabase, absDir, dryRun);

  console.log(`\n${dryRun ? "Dry run complete — nothing was written." : "Restore complete."}`);
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const restoreIdx = args.indexOf("--restore");
const dryRun = args.includes("--dry-run");

try {
  if (restoreIdx !== -1) {
    const dir = args[restoreIdx + 1];
    if (!dir) {
      console.error("ERROR: --restore requires a directory, e.g.\n  node scripts/backup-supabase.mjs --restore backups/2026-08-25T1730");
      process.exit(1);
    }
    await restore(dir, dryRun);
  } else {
    await backup();
  }
} catch (err) {
  console.error(`\nFAILED: ${err.message}`);
  process.exit(1);
}
