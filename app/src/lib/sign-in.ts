// The sign-in kept in this browser, and the one way to end it.
//
// Signing out removes only the sign-in. Answers and the saved report stay, so
// a person who signs out, or whose code stops working, picks up where they
// left off after signing in again.

type Removable = Pick<Storage, "removeItem">;

/** Browser storage keys written at sign-in (see app/page.tsx). */
export const SIGN_IN_KEYS = ["authenticated", "userRole", "accessCode"] as const;

export function signOut(storage: Removable): void {
  for (const key of SIGN_IN_KEYS) storage.removeItem(key);
}

/** Shown when the server no longer accepts the saved access code (HTTP 401). */
export const SIGN_IN_EXPIRED_MESSAGE =
  "Your access code is no longer accepted. Sign in again with the current code; your answers are saved in this browser.";
