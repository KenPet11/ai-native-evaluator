# AI native evaluator

A web app for the course Building AI Ventures. A founder answers questions about their venture; the app judges it on the six dimensions of AI strategy with the course's 36 yes/no tests and writes a short report: a scorecard, the evidence for each test, the question that would settle each open one, and at most three next moves, each tied to the course Companion chapter that teaches it.

It is the course's example app. You run it with your own accounts and keys; nothing runs on anyone else's.

## See it first

https://github.com/user-attachments/assets/a35531ae-df23-4fa0-a69c-9c2d27bb8bed

The demo (4 minutes 37 seconds, no sound) walks one evaluation of Harbor Desk, a fictional venture, from the sign-in to the finished report. The 28 seconds the report took to write are cut. A sharper copy to download is [docs/demo.mp4](docs/demo.mp4).

## What a run costs and how long it takes

Measured on a test project in December 2026 with fictional ventures, at list prices:

| | Time | Cost |
|---|---|---|
| A report: Claude Sonnet 5.5 answers the tests and writes the words, Claude Haiku 5.5 plans the searches | 21 to 28 seconds | about $0.06 to $0.08 in model calls, plus four Tavily searches |
| Its quality check, run in the background after the report is shown (gpt-6.2-sol) | 31 to 45 seconds | about $0.05 to $0.06 |
| Loading the Companion into the knowledge base, once (OpenAI embeddings) | under a minute | well under a cent |

A class of 60, each running it three times, would cost about $25 in model calls.

## The services

| Service | What it does | Needed? | Without it |
|---|---|---|---|
| Anthropic | Answers the tests, writes the report, reads scanned PDFs | Always | No report |
| Supabase | The knowledge base (the Companion's chapters), saved results as short codes, usage events | On a deployment | Reports are written without the Companion's passages, and nothing is saved |
| OpenAI | The quality check, and the embeddings that search the knowledge base | On a deployment | No quality check and no Companion passages |
| Tavily | Web searches on the venture's market and the competitors it names | Optional | Reports have no market context |
| Vercel | Hosting | For a public link | Run it on your own computer |
| Upstash Redis | Request limits shared across servers | Optional | Each server keeps its own limits in memory |
| Sentry | Error reports, with no content | Optional | Errors go to the server log only |

To swap one for another: the model calls are in `app/src/lib/models.ts`, `claude-call.ts` and `openai-call.ts`; the searches in `research.ts`; the knowledge base in `knowledge.ts` (the database's vector size must match the embedding model); the database in `supabase.ts` (Supabase's client; every query goes through it) and `app/supabase/migrations/` (Postgres with pgvector; two statements are Supabase's own, the `extensions` schema and the storage bucket for uploads); request limits in `rate-limit.ts`. Any host that runs Node.js can serve it with `npm run build` and `npm start`. A service the browser itself calls (another error reporter, an analytics script) must also be named in the page policy, `connectSources` in `app/src/proxy.ts`, or the browser refuses it.

## Privacy

A founder's answers and report stay in their own browser. The server sends them to the model and search services to do the work, and saves only short codes: each test's verdict, the founder's own read, the quality check's pass or fail per rule, the models, timing and usage events. Never the venture's name, the founder's words or the report. The app's privacy page says what each service receives and keeps.

## Where to start

- `app/README.md`: how to run it, the commands and the layout.
- `docs/design.md`: the standard, the pipeline and what is saved.
- Signing in with the admin code opens a dashboard: an overview of saved reports, a test runner with five fictional ventures and the verdicts each should get, and the knowledge base.

## License

MIT: anyone may use, change and share the code, as long as the license notice stays with it. See [LICENSE](LICENSE).
