# Independent release audit

**Verdict.** Reject `dev/lookup-verification` at `9fe8f31` as a release candidate. Its demonstration and published counts reproduced, but the checker could pass incorrect values, hide backend preloading and lose a confirmed failure. The evidence also understated fast-check's shrinking ability. With the corrections on `audit/lookup-verification`, the eight local acceptance gates pass for the documented offline keyed-read workflow. The tested package is `@repopilot/check@0.1.1`.

## What reproduced

The original checkout passed its own `npm run verify` with 16 SDK, 203 server, 20 web and 3 Chromium tests. Its 17-file tarball installed in a temporary project. Each of the 1,512 committed measurements matched a new execution on every non-timing field. A separate aggregation enumerated all 18 variants × 7 detector configurations × 3 seeds × 2 cohorts × 2 repetitions and recalculated both published tables, including execution and witness totals. The records support the original arithmetic. They also reproduce the methodological defects below.

For the audit I used a new warehouse suite, a target in the third row, colliding textual representations of different keys, changing wrong answers, finite blocking work, invalid projections, preloading and interrupted batches. I compared original and corrected SDK behaviour using the locally packed 0.1.0 implementation. Historical records and exact historical sources remain accessible with `git show 9fe8f31:<path>`.

## Findings and corrections

Locations in the second column refer to **9fe8f31**. Each reproduction describes the input or edit needed to observe the failure. The last column identifies the executable regression or independent check on the corrected tree. The SDK tests run with `npm run build -w checker` followed by `node --test checker/tests/audit.test.mjs`. Research probes run with `node --test evaluation/audit.test.mjs`.

| Severity | Original location | Reproduction and observed impact | Correction and evidence |
| --- | --- | --- | --- |
| High | `checker/src/engine.ts:25`, `checker/src/model.ts:144` | In a JS suite set `nullPolicy='typo'`, return missing from the oracle and present null from the candidate. The checker accepted the answers as equivalent. | Validate declaration types and allowed policy values before execution. SDK test “invalid runtime null policy”. |
| High | `checker/src/model.ts:14` | Compare a RegExp with the expected empty record. Both parsed as `{}`. A valid JSON record with an own field named `__proto__` also compared equal to an empty record. Each case produced a false behavioural pass. | Validate plain records and preserve their own field names through recursive validation. SDK tests “incorrect non-JSON object” and “supported JSON record field”. |
| High | `checker/src/engine.ts:89` | Preload all rows in the candidate factory, then perform an ordinary read in the batch. The original gave an unconditional cold-cost pass with 1/1. | Record setup calls separately and disqualify a preloaded window from a cold-cost pass. The regression observes one setup call, one measured call and an inconclusive cost verdict. An observed in-window excess still fails. SDK test “candidate factory”. |
| High | `checker/src/engine.ts:164`, `checker/src/plan.ts:127` | Perform two reads with allowance one, then reject the batch. Alternatively, return wrong values in world one and reject in world two. Overall became an execution error even where cost detail said fail, and the earlier world disappeared. | Re-execute the concrete input from fresh state. Match completed worlds, interrupted reads, counts and failure stage before retaining a failure. SDK returns partial evidence and replay data. CLI emits a bounded diagnostic and can save the opted-in private input. SDK tests “cost overrun”, “second-world failure”, “must recur”, plus installed CLI offline-adapter replay. |
| High | `checker/src/engine.ts:54` | Have a candidate change the caller's first fixture row during construction. The two worlds read separate versions of the caller's data. Expected changes became occurrences `[0,2]` though the declared target was 2. | Snapshot the suite before async work and isolate each world's records, including replay and reduction. Snapshot the plan's concrete cases. SDK test “mutation of caller data”. |
| High | `checker/src/evidence.ts:114`, `checker/src/evidence.ts:233` | Run revision 3 and pass revision 4 to the report builder. It labeled the result as revision 4. Changing only the comparison ancestor's contract in a report was also accepted. | Bind observations to their captured identity and verify comparison ancestry on import. Version the revised cold-window semantics so an older replay fails explicitly at contract matching. Historical observations remain viewable. SDK tests “different implementation revision”, “comparison ancestor” and “previous cold-window policy”. |
| Medium | `checker/src/evidence.ts:145` | Assign occurrence ID 987654321 and export in default pseudonymous mode. The exact application ID appears in the JSON. | Remap occurrence IDs to report-local indexes alongside key and value aliases. SDK test “pseudonymous export”. |
| Medium | `checker/src/conference.ts:48`, `checker/src/cli.ts:79` | Select a correct three-row custom suite with its target last. The two-row CLI example omitted its target and produced an invalid intervention. | Select the target while retaining its original occurrence identity. A singleton also supports the default delivery selection. SDK test “small default example” and the installed warehouse binary. |
| Medium | `checker/src/plan.ts:31` | Compare the full fixed request with its reverse. The original reassigned ID zero to another key. Cross-case occurrence tracking was misleading. | Reverse the original slots. SDK test “fixed request permutations”. |
| Medium | `checker/src/plan.ts:88`, `checker/src/engine.ts:147` | Let synchronous candidate construction block for 35 ms per world on the last case of a 25 ms plan. The original returned pass, with one completed case, after 140 ms in the observed run. | Measure monotonic elapsed time after returning from candidate work, include setup in elapsed deadlines and mark late completion incomplete. SDK test “synchronous work returning after the plan deadline”. |
| Medium | `web/src/Lookup.tsx:24`, `:119`, `:261`, `:290`, `:321`, `:330` | Import CLI evidence for numeric 1 versus string `"1"`, optional returned IDs, and partial instrumentation. Expected and observed cells could look identical, unavailable IDs appeared wrong, and a lower bound looked exact. A single-world report also appeared to have two measurements. | Preserve types and returned identities, count only observable IDs, label lower bounds and single-world traces, and retain direct mismatches when change attribution is unavailable. Chromium test “custom CLI observation” uses an actual warehouse CLI file. |
| Medium | `checker/src/cli.ts:126`, `checker/src/evidence.ts:69` | Run a failing custom suite. Human output omitted all affected slots. Removing replay identity or input yielded an undifferentiated CLI error. | Print mismatches from the already projected report, provide a replay command for suitable relative arguments, and identify the missing replay component without echoing its contents. Tested through the installed binary and SDK test “incomplete replay metadata”. |
| High | `evaluation/run.mjs:65`, `:125` | Supply the four-slot fixed example to the mapped fast-check arbitrary with the property that fewer than two slots are required. Original fast-check performed zero shrinks and returned four. | Supply the inverse mapping from concrete case to generator inputs. The same fast-check version now returns two slots. Research test “externally supplied paired example”. |
| High | `evaluation/run.mjs:125`, `:127`, `:138` | Record the requests on the passing registration map at seed 773. After the common initial pair, the next dispatch was all four keys for handwritten, `[103]` for fast-check and `[102,104]` for RepoPilot. The paired comparison exposed detectors to different inputs. | Share the complete ordered stream up to detection or exhaustion. All three mixed detectors execute identical search traces on the passing control. Research test “same complete search prefix”. The ordinary-example and explicit ablation protocols retain their declared interventions. |
| High | `evaluation/run.mjs:125`, `:151`, `:157` | Throw from the fast-check candidate. It returned both confirmed=false and unresolved=false. Then emit a distinct wrong answer on every invocation. Handwritten and fast-check returned confirmed=true. RepoPilot could test stability without requiring the same initial observation. | Inspect fast-check's result and counterexample, compare concrete fresh observations and reads, require RepoPilot's reducer to reproduce the discovery, and exclude unresolved evidence from scoring. Research tests “candidate exception” and “different observed answers”. |
| Medium | `evaluation/audit.mjs:33`, `:53`, `evaluation/run.mjs:262` | Change only a witness total in the generated second table, or replace one seed with an unscheduled unique value. The old reconciliation could still succeed. A run's output also lacked an explicit breakdown by fault type and matched confirmation runs. | Independently validate the full schedule, repeat equality, budgets, family/witness totals and all summary tables. Report fault-category denominators and matched external confirmations. The reconciliation regression edits both the summary and a raw record in temporary copies. |
| Low | `package.json:41` | Run `npm ls repopilot --depth=1`. The private repository root depended on itself through a local link. This added a cycle unrelated to any package import. | Remove the self-reference and update the lockfile. A fresh offline root install and installation of the SDK tarball in a separate project both succeeded. |
| Low | `e2e/lookup.spec.ts:8` | Inspect the request listener. It counted POSTs and API URLs, leaving other outgoing browser requests outside the asserted upload check. No actual upload was observed. | Track all requests and new WebSockets after page load for live execution and local report import. Both Chromium journeys assert zero. |

## Acceptance gates

| Section 10 gate | At 9fe8f31 under audit | Corrected local result and evidence |
| --- | --- | --- |
| 1. Real engine | Passed | **Passed.** The positional batch returns paid/pending with one read, the separate fallback pending/paid with two and the keyed batch pending/paid with one. Their process codes are 1, 1 and 0. Seeded identities, benign delivery and changed intervention controls also passed. |
| 2. Contract edges | Failed | **Passed.** 32 SDK tests cover the original contract edges plus the malformed projections, mutation, deadlines, warm setup, partial rejection and mixed-type cases above. |
| 3. Reduction and replay | Failed | **Passed.** Four conference occurrences reduce to the same two. Fresh confirmations, rejected unrelated reductions, revision binding, prior-policy rejection, exact failure replay and both fix comparisons passed. |
| 4. Independent distribution | Basic install passed. General custom workflow failed. | **Passed.** A clean ESM consumer installed the 19-file tarball, compiled and ran the inventory TypeScript example, then ran an independent warehouse DataLoader using public imports. Checked run, check, private save, replay, compare, bad inputs and paths containing spaces. |
| 5. Web | Bundled path passed. General evidence rendering failed. | **Passed.** Four Chromium tests exercise the original workspace and real checker, both wrong rows, call budget, changed order, replay, comparison and CLI file import. Inspected desktop and 360 px screenshots. The mobile table showed both rows with wrapped change labels and no page overflow. |
| 6. Continuity and trust | Passed locally | **Passed.** 203 server and 20 web tests, the original browser flow, immutable snapshot reads and verification binding passed. The unchanged fixture failed its intended test (8/9). Its reference patch passed all 9, and the first-flag mutant failed. The verification service checks fixture origin and byte-identical trees before execution. See `server/src/services/verification/verify.ts:136` and `trusted.ts:72`. |
| 7. Evaluation | Arithmetic passed. Baseline and confirmation failed. | **Passed.** Full 1,512 and CI subset 112 records reconcile. Five research regressions exercise shrinking, identical paired search, crashes, unstable evidence and data tampering. Benchmark limits follow below. |
| 8. Delivery | Original supported local commands passed | **Passed locally.** Clean npm installation, supported formatting, TypeScript checks, production builds, unit/integration/browser tests, package smoke and Git diff checks. CI configuration uses push/pull_request, read-only contents and a 15-minute job. Hosted execution was unobserved. There is no separate lint script. |

The specification's sections 1–3 are covered by the two local workflows, preserved starting revision and measured three-way control. Sections 4–6 are covered by the SDK, deterministic plans, bounded worlds, reduction, package and replay tests. Section 7 is covered by the browser gate, section 8 by the original server/client/fixture gate, section 9 by the measured comparison, and sections 10–11 by this gate ledger and the tested handoff. The [original detailed requirements ledger](VERIFICATION.md) maps individual requirements to source and tests. Findings above supersede its historical status and figures.

## Measured comparison

| Detector | Faulty runs detected | Valid runs flagged | Unresolved | Search worlds | Reduction worlds | Confirmation worlds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ordinary examples | 108/144 | 0/72 | 0 | 2,928 | 0 | 216 |
| Handwritten mixed checks | 144/144 | 0/72 | 0 | 2,032 | 0 | 576 |
| fast-check | 144/144 | 0/72 | 0 | 2,108 | 1,496 | 356 |
| RepoPilot | 144/144 | 0/72 | 0 | 2,366 | 2,250 | 516 |

The first paired repetition originally reported 156 → 150 total occurrences for fast-check and 156 → 80 for RepoPilot. The corrected equal-input cohort gave **155 → 60 for fast-check and 155 → 80 for RepoPilot** across 36 detected witness runs per detector. In open search the corrected totals were 156 → 57 and 90 → 66 respectively. RepoPilot additionally preserves a specific discrepancy during reduction. The detectors have different reduction guarantees. These data support fast-check as a competitive baseline and establish no general RepoPilot detection, reduction or speed advantage.

Removing the intervention detected 116/144, removing row disorder 144/144, and removing cost 108/144. A conventional mixed test with a strong oracle detected all 12 distinct faulty implementations. Seeds, cohorts and timing repeats yield 144 faulty and 72 valid runs per detector from only 18 implementations. Timings cover local instrumentation and are sensitive to concurrent load. Each record contains its measured milliseconds. The [generated tables](../evaluation/results/SUMMARY.md), [raw records](../evaluation/results/records.json) and [protocol](../evaluation/README.md) retain the breakdowns, environment and prior corpus exposure.

## Reproduction and developer handoff

From the repository root, use Node 22 and npm 10 for the full project. Chromium must be installed for Playwright. The SDK suite was also run on the official Windows x64 Node 20.11.0 binary verified against its published SHA-256 checksum.

```sh
npm ci
npx playwright install chromium
npm run verify
node evaluation/run.mjs --quick
node evaluation/audit.mjs --quick
```

Run `npm run demo` and select **Mark Bilal as paid** for the lookup viewer. Use `npm run dev` for the viewer and repository explorer together. Both startup commands were launched in a clean checkout and exercised through Chromium. The full development frontend also returned a successful proxied API health response. Use `npm run package:smoke` to build and exercise the local tarball outside the monorepo. Use `npm run evaluate` to regenerate the measured records. With the checker built, the following commands exercise the installed-package workflow from the source tree.

```sh
node checker/dist/cli.js run positional --large --save witness.json --report observation.json
node checker/dist/cli.js replay positional --input witness.json
node checker/dist/cli.js compare separate --input witness.json
node checker/dist/cli.js compare keyed --input witness.json
node checker/dist/cli.js run keyed --suite checker/tests/rack-suite.mjs
```

Expected exits are 1, 1, 1, 0 and 0. The warehouse suite's adapters keyed, stringify, partial and offline produce 0, 1, 2 and 1 respectively. Only a privately opted-in local reproduction contains raw custom inputs. Import the observation into the browser to view the trace. The [integration guide](LOOKUPS.md) includes actual tarball installation commands. The [compiled consumer example](../checker/example.ts) and [independent ESM suite](../checker/tests/rack-suite.mjs) show how to connect an existing repository method, an independent oracle and a custom loader without changing SDK internals.

The portable engine lives in `checker/src/engine.ts`, with the projection and verdict contract in `model.ts`, the planner in `plan.ts`, and identity and serialization in `identity.ts` and `evidence.ts`. The Node entry point is `cli.ts`. The viewer is `web/src/Lookup.tsx`. The independent baselines, generator, scoring and reconciliation can be inspected separately under `evaluation/`.

## Remaining limitations

- These are local release checks on Windows and Chromium. Other operating systems, browser engines, hosted CI, external adoption and production data sources were unverified. Testing the SDK on Node 20.11.0 does not establish compatibility of every development tool on that version.
- The warehouse consumer exercises public installation and real DataLoader integration. It is an audit-authored project. No third-party developer study or blind holdout was conducted.
- The candidate and oracle must describe deterministic, independent keyed reads. Work outside the injected backend depends on the suite's instrumentation declaration. Factory reads can reveal preloading, while undisclosed external work is outside the observable boundary.
- A timeout can reject late results when JavaScript yields. An infinite synchronous loop in a trusted suite still needs process-level isolation outside this SDK. Incomplete worlds yield partial evidence and a replayable input when available. The browser's full-observation format requires completed worlds.
- A report checks internal consistency. Its identity and fixture digests rely on honest suite versioning and cannot establish the authorship or truth of an imported observation. Pseudonyms retain sizes, equality and read patterns.
- Confirmations use fresh executions of the same finite case. Reduction is bounded and preserves a particular discrepancy. A passing plan or small witness cannot certify production correctness or globally minimal input.
