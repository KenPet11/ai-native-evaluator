// What the browser keeps for a person, and the helpers every step shares.
// The evaluator's own questions and the shape of its answers come with the form.

export interface ThoughtStarter {
  title: string;
  prompt: string;
  example?: string;
}

// localStorage keys, in one place to prevent typos.
// Anonymous session UUID, generated on first visit and kept in localStorage.
// Used as the primary rate-limit key and to tie a run's events together. It
// means nothing without other data and is NOT tied to anyone's identity.
export const SESSION_ID_KEY = "ai-readiness-session-id";
// The step the person was on, so "Continue" returns there after a reload or a
// later visit.
export const STEP_KEY = "ai-readiness-step";
// Names of uploaded files, by step, so the upload box shows them again after
// the person moves on. Kept apart from the answers: the names are never sent.
export const DOCUMENT_NAMES_KEY = "ai-readiness-document-names";

type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The step saved by saveStep, or null when none is saved or it is out of range. */
export function loadSavedStep(storage: KeyValueStore, totalSteps: number): number | null {
  const raw = storage.getItem(STEP_KEY);
  const step = raw === null ? NaN : Number(raw);
  return Number.isInteger(step) && step >= 1 && step <= totalSteps ? step : null;
}

export function saveStep(storage: KeyValueStore, step: number): void {
  storage.setItem(STEP_KEY, String(step));
}

const MAX_DOCUMENT_NAME_LENGTH = 200;

/** Uploaded file names by slot. Unreadable data reads as none. */
export function loadDocumentNames(storage: KeyValueStore): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(DOCUMENT_NAMES_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== ""
      )
    );
  } catch {
    return {};
  }
}

/** Save or (with "") forget the file name for one slot; returns the new set. */
export function saveDocumentName(storage: KeyValueStore, slot: string, name: string): Record<string, string> {
  const names = loadDocumentNames(storage);
  if (name) names[slot] = name.slice(0, MAX_DOCUMENT_NAME_LENGTH);
  else delete names[slot];
  if (Object.keys(names).length === 0) storage.removeItem(DOCUMENT_NAMES_KEY);
  else storage.setItem(DOCUMENT_NAMES_KEY, JSON.stringify(names));
  return names;
}

/**
 * Get the anonymous session UUID, creating one on first call. Safe to call
 * from anywhere in the browser; returns an empty string on the server.
 */
export function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = localStorage.getItem(SESSION_ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(SESSION_ID_KEY, id);
    }
    return id;
  } catch {
    // localStorage blocked or disabled: an ephemeral id still identifies the
    // current request within this page load.
    return crypto.randomUUID();
  }
}
