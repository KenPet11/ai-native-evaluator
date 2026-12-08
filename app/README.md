# AI native evaluator: web application

The Next.js 16 application.

## Run it

You need Node.js 26 or 24 (at least 26.12.1 or 24.22.1) and your own keys.

1. `npm ci`
2. Copy `.env.example` to `.env.local` and fill in at least `ACCESS_CODE` (any string you choose) and `ANTHROPIC_API_KEY`. Each setting in `.env.example` says what it does and what happens without it.
3. `npm run dev`, then open http://localhost:3000 and type your access code. A report takes under a minute. That is the whole app on two keys; the steps below add the rest, and http://localhost:3000/api/health says at any point which settings are present, whether the services answer, and what a deployment would still need.
4. For the database: create a Supabase project, put its `SUPABASE_URL` and secret key in `.env.local`, and run each file in `supabase/migrations/` in order in its SQL editor.
5. For the knowledge base: add `OPENAI_API_KEY` to `.env.local` (it makes the embeddings), clone the course repo (`git clone https://github.com/KenPet11/building-ai-ventures`), then `npm run kb:load -- <your clone>/companion`. It loads the Companion's 20 chapters (the embeddings cost well under a cent) and can be run again after the Companion changes. From then on the report is written with the Companion's passages on the venture's gaps in front of it.
6. Optional: `TAVILY_API_KEY` for web searches on the venture's market, and `ADMIN_CODE`. Signing in with the admin code opens the admin dashboard: an overview of saved reports, the test runner and the knowledge base.
7. Optional, to see saved results and the quality check on your own computer: set `RECORD_RUNS_OUTSIDE_PRODUCTION=1` in `.env.local`. Without it only a live deployment saves anything. With it, each report's codes are saved to your database, the dashboard's overview fills in, and a second model checks each report after it is shown: it answers the tests itself without seeing the report, and checks the report against ten rules. Only someone signed in with the admin code sees its result. Once the same database serves a live deployment, clear the setting and use `npm run dev:test` (below), so test runs never mix into real results.

Restart `npm run dev` after changing `.env.local`.

The dashboard reads whichever database `.env.local` names, so open it only against the database you mean to look at. Each test run is paid: about $0.12 with its quality check, and the dashboard shows each run's cost at list prices.

## Put it online

1. Import the repository in Vercel, with `app` as the root directory.
2. Add your settings as environment variables. A deployment needs `ACCESS_CODE`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, and fails without them.
3. Deploy, then open `/api/health` on your link.
4. To keep a deployment closed while you work on it, park it: set `MAINTENANCE_MODE=1` and a `MAINTENANCE_BYPASS_TOKEN` of 16 characters or more, and deploy again. Every page then shows a short notice and every API call answers 503, so nothing spends money; only `/api/health` still answers, and it reports whether parking is on. To get in yourself, open any page with `?bypass=<your token>` once; the browser keeps you in for 30 days.

Vercel adds its preview toolbar to previews for members of your team. The page policy refuses the toolbar, so the browser console lists refused frames and styles from `vercel.live` on a preview. The app is not affected, and visitors who are not on your team never get the toolbar. Tested on a Vercel preview in December 2026.

Only the live (production) deployment saves results and usage events, so previews never write to its database, and neither does your own computer unless you set `RECORD_RUNS_OUTSIDE_PRODUCTION=1` there. On a host other than Vercel, set it on the live server to save them.

## Commands

From this folder:

- `npm test`, `npm run lint`, `npm run typecheck`: free checks
- `npm run build && npm run test:e2e`: the browser test (free; run `npx playwright install chromium` once first)
- `npm run dev:test`: the app against a test Supabase project named in `.env.test.local`
- `npm run kb:load -- <companion folder>`: load or refresh the Companion's chapters (add `--test` for the test project)
- `node scripts/backup-supabase.mjs`: back up the database's tables to `backups/` (ignored by git)

## Layout

- `src/app/`: pages and API routes
- `src/proxy.ts`: what runs before every request: parked mode, the origin check on API calls, and the page policy (`src/lib/csp.ts`), which lets a page run only scripts carrying that response's nonce
- `src/lib/`: the standard and its verdict rules, the evaluation (`evaluate.ts`: the model calls, searches and knowledge retrieval), the report, the quality check (`quality-check.ts` and its rules in `quality-rules.ts`), costs, the dashboard's metrics, security, request limits, settings and schemas
- `src/lib/test-cases/`: five fictional ventures, each with the verdicts it should get
- `src/components/`: the form's, the report's and the admin dashboard's building blocks
- `supabase/migrations/`: database schema (run in order on your own Supabase project). The results tables accept only short codes, never words.
- `scripts/`: loading the knowledge base, backups, and running against a test project
- `e2e/`: the browser tests
