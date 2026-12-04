# AI native evaluator: web application

The Next.js 16 application.

## Run it

You need Node.js 26 or 24 (at least 26.12.1 or 24.22.1) and your own keys.

1. `npm ci`
2. Copy `.env.example` to `.env.local` and fill in at least `ACCESS_CODE` (any string you choose) and `ANTHROPIC_API_KEY`. Each setting in `.env.example` says what it does and what happens without it.
3. For the database: create a Supabase project, put its `SUPABASE_URL` and secret key in `.env.local`, and run each file in `supabase/migrations/` in order in its SQL editor.
4. For the knowledge base: clone the course repo, then `npm run kb:load -- <your clone>/companion`. It loads the Companion's 20 chapters (the embeddings cost well under a cent) and can be run again after the Companion changes.
5. `npm run dev`, then open http://localhost:3000 and type your access code. http://localhost:3000/api/health lists which settings are present and whether the services answer. A report takes under a minute.
6. Optional: `ADMIN_CODE` and `OPENAI_API_KEY`. Signing in with the admin code opens the admin dashboard (an overview of saved reports, the test runner and the knowledge base). With an OpenAI key, a second model checks each report after it is shown: it answers the tests itself without seeing the report, and checks the report against ten rules. Only administrators see the result.

The dashboard reads whichever database `.env.local` names, so open it only against the database you mean to look at. Each test run is paid: about $0.12 with its quality check, and the dashboard shows each run's cost at list prices.

## Put it online

1. Import the repository in Vercel, with `app` as the root directory.
2. Add your settings as environment variables. A deployment needs `ACCESS_CODE`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, and fails without them.
3. Deploy, then open `/api/health` on your link.

Only the live (production) deployment saves results and usage events, so previews and your own computer never write to its database. On a host other than Vercel, set `RECORD_RUNS_OUTSIDE_PRODUCTION=1` on the live server to save them.

## Commands

From this folder:

- `npm test`, `npm run lint`, `npm run typecheck`: free checks
- `npm run build && npm run test:e2e`: the browser test (free; run `npx playwright install chromium` once first)
- `npm run dev:test`: the app against a test Supabase project named in `.env.test.local`
- `npm run kb:load -- <companion folder>`: load or refresh the Companion's chapters (add `--test` for the test project)
- `node scripts/backup-supabase.mjs`: back up the database's tables to `backups/` (ignored by git)

## Layout

- `src/app/`: pages and API routes
- `src/lib/`: the standard and its verdict rules, the evaluation (`evaluate.ts`: the model calls, searches and knowledge retrieval), the report, the quality check (`quality-check.ts` and its rules in `quality-rules.ts`), costs, the dashboard's metrics, security, request limits, settings and schemas
- `src/lib/test-cases/`: five fictional ventures, each with the verdicts it should get
- `src/components/`: the form's, the report's and the admin dashboard's building blocks
- `supabase/migrations/`: database schema (run in order on your own Supabase project). The results tables accept only short codes, never words.
- `scripts/`: loading the knowledge base, backups, and running against a test project
- `e2e/`: the browser tests
