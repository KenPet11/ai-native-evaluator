// Server only: a short, stable fingerprint of the instructions a call sent,
// so results can be compared before and after a prompt changes. A one-way
// hash of the app's own instructions; it holds nothing a founder wrote.

import { createHash } from "node:crypto";

export function promptFingerprint(...systemPrompts: string[]): string {
  const hash = createHash("sha256");
  // Length-prefixed so ["ab", "c"] and ["a", "bc"] differ.
  for (const prompt of systemPrompts) hash.update(`${prompt.length}:${prompt}`);
  return hash.digest("hex").slice(0, 16);
}
