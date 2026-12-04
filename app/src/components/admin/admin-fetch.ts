// A request to an admin route, signed in with the code this browser holds.

import { getOrCreateSessionId } from "@/lib/assessment-data";

export async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      "x-access-code": localStorage.getItem("accessCode") || "",
      "x-session-id": getOrCreateSessionId(),
      ...init.headers,
    },
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `The server answered ${res.status}.`);
  return body;
}
