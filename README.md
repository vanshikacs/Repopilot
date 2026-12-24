# RepoPilot

RepoPilot checks whether every caller still receives the right value after a backend lookup is batched. It runs a real DataLoader against two isolated versions of a fixture, compares each ordered result with an independent oracle, and counts backend reads against a cold-window budget.

**[Open the live technical preview](https://repopilot-preview.vercel.app)** and select **Mark Bilal as paid**. Use **Compare implementations** to see which change restores the values and which also meets the read budget. The public site runs in your browser. The repository explorer and backend run locally.

Install the verified npm release in a Node ESM project:

```sh
npm install @vanshika22/repopilot-check@0.2.0
```

```js
import { assertChecked, check, conference } from '@vanshika22/repopilot-check';

assertChecked(await check(conference('keyed'), { seed: 42, count: 12 }));
```

The CLI can save a failing input, replay it exactly and compare a proposed fix. The first two commands exit 1 for the reproduced failure. The last exits 0.

```sh
npx --offline repopilot-check run positional --large --save witness.json
npx --offline repopilot-check replay positional --input witness.json
npx --offline repopilot-check compare keyed --input witness.json
```

[GitHub release](https://github.com/vanshikacs/Repopilot/releases/tag/v0.2.0) · [npm registry metadata](https://registry.npmjs.org/@vanshika22%2frepopilot-check/0.2.0) · [Installation status and checks](docs/RELEASE.md)

In an isolated extraction of a historical France VAE resolver, RepoPilot and fast-check both found the swapped candidacies and accepted the upstream fix. A single reversed-order example also caught the bug. The case study includes the original and reduced witness, the read counts and a replay against the fixed resolver. [Historical validation and reproduction](evaluation/historical/README.md)

**Change only Bilal's payment. Whose result changes?** With both registrations pending, a positional join looks correct. After Bilal pays, the recorded request order is 101, 102 and the database return order is 102, 101. The wrong join still returns the expected IDs, two results, one paid registration and one backend read.

| Measured adapter | Asha after | Bilal after | Behaviour | Calls per world / allowed | Combined |
| --- | --- | --- | --- | --- | --- |
| Positional batch | paid | pending | Fail | 1 / 1 | Fail |
| Separate reads | pending | paid | Pass | 2 / 1 | Fail |
| Keyed batch | pending | paid | Pass | 1 / 1 | Pass on this case |

```sh
npm ci
npm run demo
```

Open the local URL printed by Vite and choose **Mark Bilal as paid**. No account, API key or running API server is needed. The desktop capture below shows a real execution.

![Asha and Bilal's expected and observed registration statuses](docs/lookup.png)

For CI, call the TypeScript library beside an existing loader or use the local binary. Supported inputs are deterministic independent keyed reads in one controlled window. The suite supplies the reference and declares which backend calls can be observed. A passing sample establishes only the checked behaviour and call budget.

- [Integration, packaging, replay, architecture and one-minute walkthrough](docs/LOOKUPS.md)
- [Evaluation method](evaluation/README.md) and [actual results](evaluation/results/SUMMARY.md)
- [Independent release audit and acceptance gates](docs/AUDIT.md) · [Historical verification](docs/VERIFICATION.md)
- [Original repository explorer and trusted task-manager demo](#repository-explorer)
- [Release status and maintainer instructions](docs/RELEASE.md)

Original RepoPilot code is distributed under Apache-2.0. The historical extraction and dependencies retain their applicable notices. [License](LICENSE) · [Attribution](THIRD_PARTY_NOTICES.md)

## Repository explorer

An AI repository-onboarding and **verified-engineering** copilot. Flow: **Understand → Locate → Diagnose → Propose → Verify → Review → Contribute.**

Paste a public GitHub repo (or load the bundled demo). RepoPilot retrieves real files, maps them, answers questions with citations that are checked against the real files, diagnoses a bug report, proposes a patch, and reports **only what was actually run**.

## Principles (enforced in code and tests)
- No fabricated results. Every verification state is one of: *not run*, *static checks only*, *tests passed (executed)*, *tests failed (executed)*, *could not be executed*.
- Untrusted repository code is **never executed**. Only the byte-identical bundled fixture's tests run (see `docs/SECURITY.md`; this is not a sandbox).
- Nothing is published automatically. Issue/PR drafts are text you copy.
- Citations that don't match real files are marked *unverified* and never count as evidence; model claims with valid locations are labelled as inferences.
- AI is optional. Without a key everything deterministic still works and AI sections say so.
- Secrets live only in server env vars; the frontend bundle has none.

## Requirements
Node **>= 20.11** (developed on Node 22), npm 10+. Chromium only for e2e (`npx playwright install chromium`).

## Quick start (VS Code terminal)
```bash
npm install
cp server/.env.example server/.env        # optional: add GROQ_API_KEY + GROQ_MODEL, GITHUB_TOKEN
npm run dev                                # API :8787, web :5173
```
Open http://localhost:5173/workspace → **Load demo workspace**. Windows PowerShell: `copy server\.env.example server\.env`.

## Commands
| Command | What it does |
|---|---|
| `npm run dev` | server (tsx watch) + web (Vite) |
| `npm test` | checker, server and web unit/integration tests |
| `npm run test:fixture` | the demo fixture's own tests (expect 8 pass, 1 fail until patched) |
| `npm run typecheck` | checker, server and web workspaces |
| `npm run build` | `checker/dist`, `server/dist` and `web/dist` |
| `npm run e2e` | Playwright against the production bundle and keyless local API |
| `npm start -w server` | run built API (`node server/dist/index.js`) |

## Demo (about 3 minutes, no keys needed)
1. **Load demo workspace** → Overview states honestly that AI is not configured.
2. **Repository Map** → click `storage.js` → *Open file and explanation* (facts extracted from code).
3. **Ask the Repo**: "Where is the completed flag saved to storage?" → retrieved evidence with line ranges.
4. **Diagnose** → runs the fixture for real: **8/9 passing, 1 failing**, failure parsed to `tests/persistence.test.js`.
5. **Propose patch** → *reference patch* (adds `completed: task.completed`), shown as an unapplied diff.
6. **Verify** → server applies the diff to a temp copy and runs tests: **9/9 passing** (before/after shown).
7. **Contribution Draft** → PR text containing the real before/after numbers; edit and copy.
8. **Demo & Evaluation** → *Run evaluation* (retrieval ranking, citation validation, patch rejection, injection, verification honesty).

With `GROQ_API_KEY` + `GROQ_MODEL` set, steps add AI narrative, explanations, grounded chat answers, diagnosis and AI-proposed patches (still validated and never executed on live repos).

## Architecture
```
web (React/TS/Vite/Tailwind/React Flow)  ──HTTP──▶  server (Express/TS/Zod/Octokit)
                                                      ├ github: read-only tree+file fetch (limits, caching by commit SHA)
                                                      ├ analysis: languages, entrypoints, imports graph, tests, start-here guide
                                                      ├ retrieval: BM25 + path/symbol bonuses + concept groups + import neighbours
                                                      ├ ai: Groq provider, JSON-schema output, retries, citation validation, injection guard
                                                      ├ diagnosis → patch (strict unified-diff parse/apply, size/path limits)
                                                      ├ verification: static checks + trusted fixture test runner (temp dir, timeout, env stripped)
                                                      ├ contributions: deterministic issue/PR drafts from real results
                                                      └ evaluation: built-in eval set
fixtures/task-manager   real project with one reproducible bug + reference patch
```
Each analysis gets its own workspace id (in-memory, TTL, capped); results never leak between repositories.

## API (all under `/api`, JSON, errors `{error:{code,message,hint,requestId}}`)
`GET /health` · `GET /ai/models` · `GET /evaluation` · `POST /repositories/analyze {url}|{demo:true}` · `GET /repositories/:id` · `/:id/files` · `/:id/graph` · `/:id/file?path=` · `POST /:id/explain {path}` · `/chat {question,history}` · `/diagnose {description,expected?,error?,runReproduction?}` · `/patch {source:'ai'|'reference',diagnosisId?}` · `/verify {patchId,execute}` · `/contribution-draft {kind,patchId?,verificationId?,polish?}`. See `docs/API.md`.

## Environment variables
Server: see `server/.env.example` (all optional). Web: `VITE_API_URL` (public API origin; empty in dev). **Never put secrets in `VITE_*`.**

## Deployment
**Backend → Render (Web Service)**: root `server`-aware monorepo: Build `npm install && npm run build -w server`, Start `npm start -w server`, health check `/api/health`. Env: `CORS_ORIGINS=https://<your-vercel-domain>`, `TRUST_PROXY=true`, optional `GROQ_API_KEY`, `GROQ_MODEL`, `GITHUB_TOKEN`. Keep the repo's `fixtures/` directory in the deploy (it is read at runtime).
**Frontend → Vercel**: Root Directory `web`, build `npm run build`, output `dist`, env `VITE_API_URL=https://<your-render-service>.onrender.com`. Redeploy after changing it (it is baked at build time).
Render free instances sleep; the first request may be slow. Neither deployment was performed from this build environment (not tested).

## Troubleshooting
- *"Could not reach the RepoPilot server"* → start `npm run dev`; in production check `VITE_API_URL` and `CORS_ORIGINS` (exact origin, no trailing slash).
- *GITHUB_RATE_LIMITED* → set `GITHUB_TOKEN` (read-only) or wait until the reset time in the message.
- *GITHUB_ACCESS_DENIED* → token invalid/revoked: rotate it, or unset it for anonymous (low-limit) access.
- *AI not configured / unavailable* → set both `GROQ_API_KEY` and `GROQ_MODEL`; check `GET /api/ai/models`.
- Blank `KEY=` lines in `.env` are treated as unset.
- Demo shows "could not be executed" → `ALLOW_FIXTURE_EXECUTION` is false or Node can't spawn child processes.
- Port busy → change `PORT` and `VITE_DEV_API`.

## Known limitations
See `docs/LIMITATIONS.md`. Headlines: live repositories are analysed statically only (never run); import graph covers JS/TS/Python-style relative imports; large repos are capped (files/bytes) and say so; workspaces are in-memory; Groq paths are tested with mocks only; the retrieval concept groups were tuned partly after observing a miss on the fixture (disclosed; generalisation tests exist on a second repo).
