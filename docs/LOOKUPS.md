# Checking a loader

## Run the registration experiment

Use Node 22 and npm 10. From the checkout run `npm ci` and `npm run demo`. Open the local address printed by Vite. The lookup page needs only the web process. The **Repository explorer** link opens the original workspace, which also needs the API started by `npm run dev`.

1. Click **Mark Bilal as paid**. Read the two result rows and the measured calls. The caller IDs and total paid can both agree while the two values belong to different people.
2. Click **Compare implementations**. The same concrete request and backend order run against each adapter. Separate reads restore the values but exceed the allowance. Keyed batching meets both checks on this input.
3. In **Experiment settings**, choose four registrations. Run again, show the reduced example and replay it. Switch to ordered rows and rerun to see when the positional association happens to work.
4. Export the witness report. Importing it displays recorded observations. A browser import cannot execute a suite. The CLI replay payload is a different file format.

## Install the built package locally

From the repository, `npm run package:smoke` packs and inspects the library, installs it in an external temporary project, compiles and executes the example, and exercises the actual npm binary. A copy of the checked tarball is in `.tmp/vanshika22-repopilot-check-0.2.0.tgz`. Dependency installation needs a populated npm cache or registry access. Once installed, checks execute offline.

For a new independent ESM project, run the following PowerShell commands from the RepoPilot checkout. The temporary directory gives the consumer its own module resolution and package manifest.

```powershell
npm run package:smoke
$artifact = (Resolve-Path .tmp/vanshika22-repopilot-check-0.2.0.tgz).Path
$consumer = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
Push-Location $consumer.FullName
npm init -y
npm pkg set type=module
npm install $artifact
npm install --save-dev typescript@5
Copy-Item node_modules/@vanshika22/repopilot-check/example.ts .
npx tsc example.ts --strict --target es2022 --module nodenext --outDir out
node out/example.js
npx --offline repopilot-check run keyed
Pop-Location
```

The package is distributed here as a local tarball. Its ESM entry has TypeScript declarations. The module compatibility target is Node 20.11+, with SDK verification on Node 20.11.0 and full local verification on Node 22.20.0. The browser entry uses structured cloning and Web Crypto on localhost or a secure origin.

## Attach an existing loader

Start from [the compiled consumer example](../checker/example.ts). Provide versioned suite and adapter identities, a fixture and an independent oracle. In `create(read)`, construct a fresh repository object with the supplied backend method. Return its batch function. Project the actual result into a declared outcome. An application that constructs its own DataLoader can supply `createLoader(batch, options)`. Forward the instrumented batch boundary, scheduler and cache options. The installed DataLoader resolves a value per request position and rejects an individual slot returned as an Error. An exception thrown by the whole batch has a separate execution status.

Use stable string or finite number keys. For composite identity, supply an injective representation, such as JSON encoding a fixed tuple of primitive tenant ID and local ID. Number 1 and string "1" remain distinct. Specify legitimate missing keys explicitly. Never supply ranks, changing authorization context, time-dependent reads or writes as independent keyed values.

An oracle should inspect an isolated source snapshot and describe one occurrence without calling the candidate. In the stock example it scans the fixture while the candidate builds a map. Use `outcome(value, optionalReturnedKey)`, `missing`, or an explicit error code. For a declared rejected slot return a `KeyError` from the batch function. A valid null, a missing row and a whole-batch fault have different representations. When the adapter cannot distinguish null from absence, choose `nullPolicy: 'indistinguishable'`. Choose `'null-means-missing'` only when the public contract actually equates those observations. Rich projected values use bounded JSON arrays or records.

`assertChecked(await check(suite, {seed: 42, count: 12}))` runs the fixed controls and a bounded seeded plan. Supply `cases` to run a concrete plan and inspect `details`, `coverage`, `reasons`, `failure` and `partialFailure` for individual results. A confirmed incomplete pair includes the completed worlds, interrupted read trace, measured allowance and a replay input. A full viewer report requires complete worlds. `observe` runs a single input. `investigate` confirms and reduces failures. An intentionally empty request tests the zero-read rule. An entire plan with no valid paired check cannot earn a combined pass.

## Reproduction and permissions

From the repository after building the checker:

```sh
node checker/dist/cli.js check keyed --seed 42 --cases 12
node checker/dist/cli.js run positional --large --save witness.json --report observation.json
node checker/dist/cli.js replay positional --input witness.json
node checker/dist/cli.js compare separate --input witness.json
node checker/dist/cli.js compare keyed --input witness.json
```

Expected exit codes in order are 0, 1, 1, 1 and 0. A regression remains a failing process even when replay succeeds. Exit 2 covers invalid input, incompatible identity, execution errors and inconclusive runs without a confirmed violation. Use `--json` for machine-readable observations. With an installed package, replace `node checker/dist/cli.js` with `npx --offline repopilot-check`.

For trusted local modules, explicitly select `check my-adapter --suite "./my suite.mjs"`. A default export accepts the adapter name and returns the suite. Use ESM .mjs or ESM .js. Local modules run with the invoking user's permissions. Never select downloaded or unreviewed code. Reports cannot select a module. CLI imports, file IO and arguments live in the Node entry only. RepoPilot adds no network calls to lookup execution.

Default custom reports replace identities and projected values with consistent tokens. Select safe projections at the adapter boundary. Cardinality, ordering, equality relationships, declared versions/fingerprints and read patterns can still identify a small dataset. `--private` opts into raw projected values and is required to save custom replay inputs. The SDK exposes full local observations to its caller. Errors thrown by an application and a trusted module's own logging are outside the exporter's control.

## Architecture

- **Identity and truth.** [model.ts](../checker/src/model.ts) declares stable occurrence IDs, ordered case choices, outcome validation, comparison and verdicts. The oracle is evaluated against a fresh clone for each occurrence. Key lookup maps use primitive identity. Structural comparison orders object field names and preserves array order and types.
- **Planning.** [plan.ts](../checker/src/plan.ts) schedules empty, singleton, repeated, permitted missing, ordered, reversed, mixed and partition-boundary controls. Bounded Fisher–Yates permutations use a seeded integer generator. Delivery and request permutations are separate choices. The concrete case is authoritative during replay.
- **Worlds.** [engine.ts](../checker/src/engine.ts) allocates a new source, backend, loader, cache and dispatch queue for each run. All loads are issued before draining the queue. The fake backend filters a declared delivery permutation to distinct, existing requested keys. It returns mutable copies. The second world replaces exactly the target row's data. The oracle must change on exactly the target occurrences. Each world is compared with its oracle, then the expected and actual change sets are compared. Diverging dispatch/read traces limit causal attribution.
- **Cost.** Allowance is computed before the factory runs. For a cold window, count distinct keys with caching and occurrences without it. An empty window allows zero. Otherwise allow one unlimited batch or the ceiling of count divided by the positive batch limit. A smaller internal batch size earns no extra allowance. The trace records each dispatch, cache hit, read and returned key list. Reads during candidate construction are recorded separately as setup. A preloaded window cannot establish a cold-cost pass. A repeatable excess in the measured window survives a subsequent batch rejection. Partial instrumentation can establish an observed excess but cannot establish a pass. Omitted cost is unassessed. A read count measures calls, not elapsed service time.
- **Reduction.** Confirm the original from fresh state, then delete groups and single occurrences, keeping order and stable IDs. Every trial runs against the same delivery contract and a recalculated allowance. A fingerprint includes world, occurrence, logical key, discrepancy, changed sets and read excess. Two further fresh replays check the final witness. Instability is inconclusive. The attempt log records accepted and rejected deletions. This is a bounded reduced example with no global minimality guarantee.
- **Evidence.** [evidence.ts](../checker/src/evidence.ts) contains strict observation and replay schemas. SHA-256 digests identify the fixture and versioned contract for compatibility. Version 0.1.1 reads historical 0.1.0 observations. Exact replay across the changed cold-window policy requires regenerating the payload under the new policy. The suite author must update implementation and oracle revisions when their meaning changes. These identifiers do not authenticate external reports. Exact replay checks adapter identity. Compare mode relaxes only the adapter identity/revision. A browser import is size-checked, parsed as data, structurally validated, checked against counts and independently reassessed.
- **Cost of the checker.** For R fixture rows and K occurrences, the reference scan and isolated clones cost O(KR) for the scalar examples. Each backend call currently filters the delivery list against up to K keys, O(RK). A keyed candidate maps rows in O(R+K). Trace memory grows with the requests, emitted keys and projected data. A case admits up to 64 requests and fixture rows, 128 reads per world and 64 reduction attempts. One asynchronous world has a 1.5-second deadline. Suite plans have explicit case and time limits. A synchronous infinite loop in a trusted local adapter can still block Node. The runner is a test harness, not process isolation.

For a single known unordered lookup, a key-based join plus a well-written mixed-batch test can suffice. The reusable checks add repeatable legal perturbations, preservation of a particular discrepancy during reduction, and portable evidence. See the [measured comparison](../evaluation/results/SUMMARY.md) before drawing performance or detection conclusions.
