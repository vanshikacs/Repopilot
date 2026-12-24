# Historical verification at 9fe8f31

The following ledger records the original implementation claims and measurements. See the [independent audit and corrected results](AUDIT.md) for reproduced results, counterexamples and the current gate verdicts.

Development branch `dev/lookup-verification` began at `c63fa36`. The checkout was clean and main tracked origin/main. The original suite passed 201 server and 20 web tests. Type checking and production builds passed before the changes. The unpatched fixture reproduced its intended failure (8/9). The initial Playwright startup failed inside tsx on Windows user lookup. Browser verification now serves the built application and the real API with an explicit keyless configuration in the test process.

## Acceptance gates

| Section 10 gate | Local status | Evidence |
| --- | --- | --- |
| 1. Real engine | PASSED | Three adapters run against fresh pairs. The two returned IDs, length and paid count agree even in the failing positional case. Tests change keys, projection, row order and value independently. |
| 2. Contract edges | PASSED | SDK tests exercise duplicate target occurrences, cache hit and dispatch counts, distinct string/number keys, finite limits, sparse reads, null policies, structured values, per-slot rejection, whole-batch rejection, malformed shapes, extra reads, partial instrumentation, zero coverage, invalid independence, cancellation and unstable replay. |
| 3. Reduction and replay | PASSED | The four-person swap reduces to two stable occurrences. Deletions producing a crash or another discrepancy are rejected. Fresh confirmations, budget exhaustion, seed determinism, incompatible identity/fixture/contract and both revised implementations are tested. |
| 4. Distribution | PASSED | npm inspected and packed 17 files. A clean external ESM consumer installed the tarball, compiled and ran the included inventory example, and invoked the installed binary. Offline smoke also passed with the populated npm cache. |
| 5. Web | PASSED | Chromium used public UI controls and the actual checker. Covered both wrong rows, calls, adapter comparison, ordered rows, reduction, replay, a CLI-generated file, inert text, malformed and oversized imports, state invalidation, keyboard activation and 360px viewport. Desktop and phone captures were inspected. No POST or API request occurred in the lookup workflow. |
| 6. Continuity | PASSED | API, client, trusted fixture and original browser journey passed. Fake moving-branch reads used the resolved commit. Drafts rejected cross-patch and cross-workspace verification. Mixed persistence rejected a first-flag mutant and passed the correct fix. Existing byte-identity execution guards remain in force. |
| 7. Evaluation | PASSED | Three real DataLoader suites, 18 variants, seven detector configurations, three seeds, two cohorts and two repetitions. 1,512 raw records reconciled with generated summaries. Repeated non-timing fields agree. The reduced CI evaluation was executed locally. |
| 8. Delivery | PASSED | Clean npm installation, formatting, type checks, server/web/SDK tests, production builds, browser checks, package smoke, control tests, full evaluation and diff checks. Read-only, secret-free CI has a 15-minute job limit. Hosted CI was not observed. The checkout has no separate lint command. |

## Requirements and evidence ledger

| Section | Verified requirement | Inspect or repeat |
| --- | --- | --- |
| 1 | Local independent keyed-read correctness and cost, offline execution after install, primary browser investigation and secondary original workspace | `npm run demo`, `npm run dev`, [walkthrough](LOOKUPS.md) |
| 2 | Clean baseline, repository landmarks, npm/TypeScript conventions, separate branch, local-only changes, existing package and fixture checks | Baseline above, lockfile diff, original tests in server/tests and web/src/test |
| 3 | Concurrent two-person swap, equal initial values, changed field in a fresh world, unchanged ID/length/aggregate, wrong actual change set | checker/tests/core.test.mjs, web/src/Lookup.tsx |
| 3 | Same cold-window cost policy across three adapters, larger reducible input, benign delivery, alternate identities and intervention | checker/src/conference.ts, checker/tests/integrity.test.mjs |
| 4 | Typed versioned library, browser-safe entry, Node-only CLI, public-only compiled consumer | checker/package.json, checker/example.ts, scripts/package-smoke.mjs |
| 4 | Developer factories, injected reads, independent oracle, fixed context, stable keys, canonical composite identity and observable outcomes | checker/src/model.ts, checker/src/engine.ts, evaluation/corpus.mjs |
| 4 | Seed, concrete plan, bounds, replay identity, projected evidence, assertion helper, invalid/no-coverage handling | checker/src/plan.ts, checker/src/evidence.ts, checker/tests |
| 5A | Empty, singleton, duplicate, mixed, missing, per-key fault, lawful request and delivery order, finite partition boundaries, deterministic generation | SDK tests plus the three evaluation fixtures |
| 5A | Concrete stable occurrence IDs, bounded plan/work/retention, progress counts and reasons | `check` results and checker/src/plan.ts |
| 5B | Isolated source/outputs/caches, all loads issued before await, controlled dispatch, typed safe execution failures, deadline and cancellation | checker/src/engine.ts, checker/tests/integrity.test.mjs |
| 5B | Structural comparisons preserve slot order, errors and values. Changed sets and each world's oracle are assessed separately. Changed dispatches limit attribution. | `assess` in checker/src/model.ts, mismatch trace in viewer |
| 5C | Count real backend calls and cache hits, including parallel and redundant reads. Compute allowance up front. Partial cost and omitted cost have distinct states. | Cached and uncached A,B,A cases and custom-loader budget tests |
| 5D | Combined and separate verdicts, execution gaps, stable fingerprint, group and single deletions, retained original/best/history, bounded attempts and fresh replays | SDK core/integrity tests, `investigate` |
| 6 | Trusted local ESM suites, CLI run/check/replay/compare, JSON and process codes, spaces in filenames, independent consumer | scripts/package-smoke.mjs, checker/example.ts |
| 6 | Strict versioned inert import, bounds, digest compatibility, revision/contract checks before replay, exact concrete comparisons | checker/src/evidence.ts, browser and SDK negative tests |
| 6 | Pseudonymous default exports for local suites, opt-in private data, sentinel checks, safe errors, no automatic module discovery | checker/tests/integrity.test.mjs, CLI smoke, [trust boundary](LOOKUPS.md) |
| 7 | One-click intervention, initial statuses, two affected cells, weak checks, ordered trace, before/after reads, live comparison | e2e/lookup.spec.ts and docs/lookup.png |
| 7 | Seed/order/size choices, reduction, replay, reset, local export/import, cancellable UI state, accessible control labels, focus and small-screen layout | web/src/Lookup.tsx, web/src/lookup.css, Chromium checks |
| 8 | Immutable snapshot reads, selected/absent/limited file reporting, explicit/implicit draft binding, workspace isolation | server/tests/binding.test.ts and server/tests/api.test.ts |
| 8 | Citation locations distinguished from semantic evidence, heuristic test selection, bounded interpretation of passing tests | server/src/services/ai/tasks.ts, diagnosis/diagnose.ts, verification/verify.ts, structured and API tests |
| 8 | Original task-manager bug preserved. Mixed flags tested with fixed local negative control and intended patch | `npm run test:control`, server/tests/verify.test.ts, e2e/demo.spec.ts |
| 9 | 12 faulty and 6 valid alternatives across three domains, per-variant rationales, controls and separate truth outside detectors | evaluation/corpus.mjs and evaluation/run.mjs |
| 9 | Ordinary examples, handwritten checks, independent fast-check and RepoPilot. Equal search ceilings, separately charged reduction and confirmation, paired/search cohorts and three ablations | [Protocol and prior exposure](../evaluation/README.md) |
| 9 | Raw data, repeated timings, reproducibility, denominator/false alarm/miss/effort reconciliation, CI subset and future developer-study protocol | [Generated results](../evaluation/results/SUMMARY.md), `node evaluation/run.mjs --quick` |
| 10 | All eight local acceptance gates, original flow and clean install, local CI-equivalent checks | Gate table above and .github/workflows/verify.yml |
| 11 | Quick start, actual results and screenshot, public usage, local permissions, scope, algorithmic tradeoffs, demo, evidence and final audit | [README](../README.md), [architecture](LOOKUPS.md), [evaluation](../evaluation/README.md) |

## Observed results

- On Node 22.20.0/npm 10.9.3, the clean-install run passed 16 SDK tests, 203 server tests and 20 client tests. Three Chromium scenarios covered the lookup and original explorer. Production build, type checking and formatting completed successfully.
- The bundled task-manager intentionally exits 1 before applying its reference fix, with 8 passing and 1 failing. The patched suite passes all 9. A separate first-flag mutant was rejected at the mixed persistence assertion.
- SDK/CLI/browser agree on Asha paid and Bilal pending for the positional candidate. The fallback returns the right answers with two calls; keyed batching returns the right answers with one. Budget is one per world.
- Installed CLI exit codes were 0 for keyed, 1 for positional, 1 for separate reads, 2 for invalid configuration, 1 for exact failure replay, 2 for incompatible replay, 0 for the keyed comparison and 1 for the separate-read comparison.
- Full experiment: ordinary example tests detected 108/144 faulty runs. Handwritten, fast-check and RepoPilot each detected 144/144. Each detector flagged 0/72 valid runs. These denominators repeat 12 faulty and 6 valid variants. There were no unresolved runs. Removing paired interventions reduced detection to 116/144; removing the cost check yielded 108/144; removing backend disorder retained 144/144. Request permutations still exposed order-sensitive faults.
- On the first timing repetition of the paired cohort, RepoPilot reduced 156 total request occurrences to 80 across detected witnesses; fast-check reduced 156 to 150. In open search, fast-check ended with 57 occurrences versus RepoPilot's 66. RepoPilot used more reduction executions. These data establish no general competitive advantage.

## Reproduction and limits

Use `npm run verify` for the local release checks after `npm ci` and `npx playwright install chromium`. Use `npm run evaluate` to regenerate measured records and timings. Run the packed external consumer with `npm run package:smoke`. The [developer guide](LOOKUPS.md) includes exact standalone installation, demo, failure replay and comparison commands.

External user studies, adoption, other browser engines, hosted CI and production database latency were outside the observed verification. Node 22 and Chromium were tested locally on Windows. The package targets Node 20.11+, but the minimum runtime was not independently exercised. Outcomes depend on a trustworthy independent oracle, honest instrumentation, declared semantics and stable source revisions. A synchronous local suite has the permissions and execution limits of its invoking process.
