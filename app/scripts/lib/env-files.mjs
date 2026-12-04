// Reading the app's env files from scripts, without printing any value.

import { existsSync, readFileSync } from "node:fs";

/** The KEY=value pairs in an env file, or null when the file is missing. */
export function readEnvFile(file) {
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

/** A Supabase project's ref, from its URL. */
export function projectRef(url) {
  try {
    return new URL(url).hostname.split(".")[0];
  } catch {
    return null;
  }
}
