// The market searches: when they run, what they send, and what is kept.

import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyAnswers, type Answers } from "./assessment-data";
import { runResearch, searchTavily } from "./research";

function answers(change: (a: Answers) => void = () => {}): Answers {
  const a = emptyAnswers();
  a.venture = {
    name: "Harbor Desk",
    oneLine: "Agents that answer carriers' questions overnight",
    serves: "Small freight brokerages",
    stage: "selling",
    teamSize: "2-5",
    builtWithAgents: "yes",
    competitors: "Parade",
  };
  change(a);
  return a;
}

function planner(queries: string[] | Error) {
  return {
    beta: {
      messages: {
        stream: () => ({
          finalMessage: async () => {
            if (queries instanceof Error) throw queries;
            return {
              model: "claude-small",
              stop_reason: "end_turn",
              content: [{ type: "text", text: JSON.stringify({ queries }) }],
              usage: { input_tokens: 500, output_tokens: 80 },
            };
          },
        }),
      },
    },
  } as unknown as Anthropic;
}

function tavilyReturning(byQuery: (query: string) => unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const { query } = JSON.parse(String(init.body)) as { query: string };
      return new Response(JSON.stringify(byQuery(query)), { status });
    })
  );
  return calls;
}

const signal = () => new AbortController().signal;

afterEach(() => vi.unstubAllGlobals());

describe("runResearch", () => {
  it("does nothing without a key", async () => {
    const calls = tavilyReturning(() => ({ results: [] }));
    const research = await runResearch(planner(["q"]), answers(), { tavilyKey: undefined, signal: signal() });
    expect(research).toEqual({ outcome: "skipped_no_key", results: [], searches: 0, plan: null });
    expect(calls).toHaveLength(0);
  });

  it("does nothing when the venture says nothing to search for", async () => {
    const blank = answers((a) => Object.assign(a.venture, { oneLine: " ", serves: "", competitors: "" }));
    const research = await runResearch(planner(["q"]), blank, { tavilyKey: "k", signal: signal() });
    expect(research.outcome).toBe("skipped_nothing_to_search");
  });

  it("runs at most four distinct searches and keeps at most ten results, each once", async () => {
    const calls = tavilyReturning((q) => ({
      results: [1, 2, 3].map((n) => ({ title: `${q} ${n}`, url: n === 1 ? "https://shared.example/a" : `https://${q}.example/${n}`, content: "x" })),
    }));
    const research = await runResearch(planner(["a", "b", "a ", "c", "d", "e"]), answers(), { tavilyKey: "k", signal: signal() });
    expect(research.outcome).toBe("ran");
    expect(research.searches).toBe(4);
    expect(calls.map((c) => JSON.parse(String(c.init.body)).query)).toEqual(["a", "b", "c", "d"]);
    expect(research.results.filter((r) => r.url === "https://shared.example/a")).toHaveLength(1);
    expect(research.results.length).toBeLessThanOrEqual(10);
    expect(research.plan?.usage.inputTokens).toBe(500);
  });

  it("reports a failed plan as failed, without throwing", async () => {
    const research = await runResearch(planner(new Error("network")), answers(), { tavilyKey: "k", signal: signal() });
    expect(research).toMatchObject({ outcome: "failed", results: [], searches: 0 });
  });

  it("stops when the run is stopped", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      runResearch(planner(new Error("aborted")), answers(), { tavilyKey: "k", signal: controller.signal })
    ).rejects.toThrow();
  });
});

describe("searchTavily", () => {
  it("sends the key as a bearer token and keeps only web pages, trimmed", async () => {
    const calls = tavilyReturning(() => ({
      results: [
        { title: "Freight AI", url: "https://www.freight.example/ai", content: "y".repeat(2000) },
        { title: "Bad", url: "javascript:alert(1)", content: "z" },
        { title: "", url: "https://untitled.example/", content: "w" },
        { title: "No content", url: "https://empty.example/" },
      ],
    }));
    const results = await searchTavily("freight AI", "secret-key", signal());
    expect(calls[0].url).toBe("https://api.tavily.com/search");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer secret-key");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ query: "freight AI", max_results: 3, search_depth: "basic", topic: "general" });
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ title: "Freight AI", host: "freight.example" });
    expect(results[0].content).toHaveLength(600);
    expect(results[1].title).toBe("untitled.example");
  });

  it("returns nothing on an error status", async () => {
    tavilyReturning(() => ({ error: "bad key" }), 401);
    expect(await searchTavily("q", "k", signal())).toEqual([]);
  });
});
