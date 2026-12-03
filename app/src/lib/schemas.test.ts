import { describe, expect, it } from "vitest";
import { eventsRequestSchema } from "./schemas";

// The events endpoint must never become a channel for assessment content.
describe("eventsRequestSchema", () => {
  it("accepts an allowed event with short scalar metadata", () => {
    const r = eventsRequestSchema.safeParse({ events: [{ event_type: "assessment_started", metadata: { step: 2 } }] });
    expect(r.success).toBe(true);
  });

  it("rejects event types that are not on the allow-list", () => {
    const r = eventsRequestSchema.safeParse({ events: [{ event_type: "free_text_note" }] });
    expect(r.success).toBe(false);
  });

  it("rejects long strings and nested objects in metadata", () => {
    const long = eventsRequestSchema.safeParse({ events: [{ event_type: "report_error", metadata: { note: "x".repeat(121) } }] });
    const nested = eventsRequestSchema.safeParse({ events: [{ event_type: "report_error", metadata: { org: { name: "Acme" } } }] });
    expect(long.success).toBe(false);
    expect(nested.success).toBe(false);
  });

  it("rejects an empty batch and batches over 20", () => {
    const e = { event_type: "assessment_started" };
    expect(eventsRequestSchema.safeParse({ events: [] }).success).toBe(false);
    expect(eventsRequestSchema.safeParse({ events: Array(21).fill(e) }).success).toBe(false);
  });
});
