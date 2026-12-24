# Olympus IV release review

**Decision: limited technical preview for local evaluation.** RepoPilot assembled a historical ordering failure, cold-read measurement and replay into one workflow. A competent team maintaining only this resolver can get the regression coverage with one example. The current evidence supports evaluating the package with teams that repeatedly investigate similar batch loaders. It does not establish demand or reduced engineering time.

## Release notes for the local candidate

The SDK remains `@repopilot/check@0.1.1`. The additions are the licensed France VAE extraction, an independent installed consumer, the seeded comparison, the evidence files and a browser check for viewing the replay and fix. Public package code, exports and dependency versions are the same as the audited release candidate. No API stability commitment beyond this revision was tested.

**Proposed repository description:** A local TypeScript SDK and CLI for checking batched keyed reads against an independent oracle, tracing backend calls and replaying failures against a proposed fix.

Suggested topics: TypeScript, DataLoader, GraphQL, property-based-testing, developer-tools.

## Release gates

| Gate | Verdict | Evidence and scope |
| --- | --- | --- |
| 1. Baseline and continuity | PASSED | Started clean on audit/lookup-verification at 6abb74711126834f0ddd54b46ae5974064c6e59b. Existing regression suites ran, with no engine edits. |
| 2. Research | PASSED | Four cases in three repositories. The register links pinned source, fixes, tests or absence of a test in the patch, and licenses or missing permissions. |
| 3. Historical failure | PASSED at Level 2 | Actual resolver statements for both versions ran behind an injected backend. Wrong caller association in the parent, expected IDs and values after the fix. No Level 1 run. |
| 4. Independent package integration | PASSED | Clean external ESM consumer installed the actual 19-file tarball. All checker imports use its public package entry point. Both SDK and installed CLI ran. Archive SHA-256 was 0d14e220fdb94a39d8ee629ec54833e5bda801c026e3c7e61cf32a20797778d3. |
| 5. Semantics and negative controls | PASSED within declared scope | Ordered parent passes, reversed parent fails, fixed controls pass. SDK regressions cover preloading, partial instrumentation, malformed projection, unsupported transformations, missing/null and interrupted pairs. |
| 6. Competitive evaluation | PASSED | Three shared seeds, equal case and trial ceilings, identical concrete inputs and fresh confirmations. One mixed example also detects the association error. Both tools tied on detection and final occurrence counts. |
| 7. Diagnostics | PASSED | CLI run/replay/compare/incompatible replay exited 1/1/0/2. Four reduction trials retained A and B, with three fresh confirmations. Raw observations preserve returned ID, value, caller and read history. |
| 8. Integrity | PASSED | Protocol set before scoring. Both repeats matched. An isolated full synthetic regeneration matched all 1,512 committed records excluding timing. The existing audit reconciled the full and 112-record subsets. |
| 9. Trust and privacy | PASSED for tested paths | Only reviewed resolver statements plus local harness and installed dependencies ran. No downloaded hooks. Raw/private data is synthetic. The two pseudonymous reports pass import validation and generated zero observed outgoing browser requests or WebSockets in the import test. Local suites still execute with the caller's permissions. |
| 10. Existing product and UI | PASSED | 203 server tests, 20 web tests, original browser journeys, mobile layout, live payment demo and external evidence imports passed. |
| 11. Build, runtime and CI | PASSED locally | Production builds, type checks, format check, fixture control, 32 SDK tests, five synthetic research tests, five Chromium scenarios and package smoke passed. SDK tests also passed on the previously checksum-verified Node 20.11.0 binary. CI definition uses Ubuntu, Node 22 and read-only contents. Hosted run unverified. |
| 12. Documentation and distribution | FAILED for public distribution | Research, instructions, installation, replay, release notes and limitations are available. RepoPilot has no root license or SDK license declaration. The Apache license accompanies only the historical extraction. An owner decision and matching package metadata are required before an open-source release. |

## Verification commands

Locally exercised on Windows with Node 22.20.0 and npm 10.9.3. Each command below succeeded in the working checkout. For the historical suite the wrapper checks the intentional failing CLI exits individually. The initial package smoke attempt hit restricted npm-cache writes. It passed using the existing cache offline. The package inspection found only compiled JS, declarations, README, example and manifest. No project credentials or historical fixtures enter the archive.

```powershell
npm.cmd run format:check
npm.cmd test
npm.cmd run test:control
npm.cmd run typecheck
npm.cmd run e2e
$env:REPOPILOT_OFFLINE='1'
npm.cmd run package:smoke
.\evaluation\historical\reproduce.ps1
node evaluation/run.mjs --quick
node evaluation/audit.mjs --quick
node evaluation/audit.mjs
git diff --check
```

The full synthetic regeneration used the absolute paths to `evaluation/run.mjs` and `evaluation/audit.mjs` with a fresh output working directory. The measured timing fields vary. The clean install instructions in the root README require an npm registry or prepopulated cache, and Playwright requires its matching Chromium distribution.

## Technical walkthrough

- **Why can a singleton or a count check miss the fault?** With one requested key there is no competing row. A permutation keeps the row count and can preserve all status counts. The historical resolver even made the correct number of reads.
- **Where does truth come from?** The oracle looks up the requested ID in the world snapshot. The adapter projects the actual returned ID and status. A distinct target replacement lets the checker compare which caller occurrences changed. The original synthetic demonstration explains why a candidate that echoes the requested ID can still return another row's status.
- **What is counted?** Each call through the injected backend counts once. One DataLoader dispatch can perform one bulk read or a loop of individual reads. With caching the cold budget uses distinct keys, otherwise it uses occurrences, divided by the maximum batch size and rounded up. Empty requests allow zero. Duplicate callers retain separate occurrence IDs even if one cache entry serves both. Outside work cannot be priced this way.
- **What did the previous audit change?** Among other findings, a preloaded cache could conceal initial reads, invalid projections could compare equal and a later rejection could erase a confirmed discrepancy. The corrected SDK tracks setup and partial evidence. The audit also repaired the fast-check shrinking comparison. [Audit and original measurements](../../docs/AUDIT.md)
- **What can replay establish?** It reruns concrete inputs against a matching fixture, policy and declared adapter revision. The bounded reducer checks the discrepancy after each deletion. A comparison permits a changed adapter. Repeated agreement on the witness gives no global minimality or production correctness guarantee. Seed/path replay in fast-check also requires the matching property and generator.
- **Why maintain this package?** The trace and compatible fix comparison can serve as a reproducible handoff between engineers. A second developer independently integrating a different real loader, recording setup work and evaluating both workflows would test that hypothesis. If the handoff has little value in practice, maintain the example and avoid expanding the engine.

Two factual résumé bullet candidates for this AI-assisted project:

- Validated a TypeScript batch-lookup checker on a source-faithful extraction of a historical France VAE bug, preserving the faulty and fixed revisions, caller-level evidence and offline replay.
- Compared a packaged SDK with fast-check over identical seeded cases and bounded reductions. Both reduced the historical failure to two callers, and a deterministic reversed-order test caught it directly.

The first Windows archive converted source files to CRLF and failed the existing format gate on 26 files. A targeted Git attributes change preserves LF for the four source extensions under that check. An archive exported again with Windows autocrlf enabled passed the same format check. The CI workflow now also runs the historical comparison and checks its regenerated measurements against the recorded files.

In a temporary source export, a clean offline install added 370 packages with lifecycle scripts disabled. The LF-preserving checkout passed formatting, unit tests, control, type checks and builds. Its first integrated browser run passed four of five scenarios. A fixture-test subprocess in the legacy demo exited with Windows status 3221225786; the other four scenarios passed. The specific cause of the termination is unverified. A fresh run of all five browser scenarios passed in 13.7 seconds. The remaining package smoke, full evaluation and diff check then exited successfully. This clean verification completed across retries. The separately installed historical consumer also passed the ten post-scoring boundary probes.

Final branch audit/lookup-verification, with local uncommitted changes to the historical evaluation, README, browser regression, Git attributes and CI workflow. No branch was pushed or merged, no package or site was published or deployed, and no maintainer was contacted.
