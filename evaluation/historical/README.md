# One real ordering bug, three ways to find it

France VAE's GraphQL feasibility loader once returned candidacies in database order. A caller asking for A and B could therefore receive B and A, even though both rows existed and one backend call served the batch. We executed the relevant pre-fix and post-fix resolver bodies in a local consumer. One reversed-order example, fast-check and RepoPilot all distinguished the two versions. The practical reason to consider RepoPilot here is its per-caller trace, saved reproduction and fix comparison. This experiment found no detection or final-witness-size advantage. [Historical fix by Alexandre Garbe](https://github.com/betagouv/reva/commit/d3873974989da99649c86297d9ffea64a5b72b62)

## Candidate register

Research started with public issue and commit searches for DataLoader and wrong order, ordering, duplicate batching and disabled caching. General discussions such as [graphql/dataloader #66](https://github.com/graphql/dataloader/issues/66) describe the contract but do not identify a faulty/fixed application pair. Four candidates had inspectable revision evidence. Level 2 means reviewed historical statements executed with replacement infrastructure. Level 4 means source inspection only.

| Candidate and decision | Failure, fix and reproduction boundary | Historical evidence |
| --- | --- | --- |
| France VAE, **Level 2**, selected | TypeScript, Mercurius 10.0.0 and Prisma Client 4.13.0 in the historical lock. The feasibility loader forwarded the result of a bulk ID query. The fix searches returned rows for each caller's ID. Both resolver bodies fit a deterministic in-memory adapter. The fix commit changes only the loader. The adjacent feasibility tests cover counts and lists. No dedicated order regression or associated PR was identified for this commit. | [Parent source](https://github.com/betagouv/reva/blob/ce63fd09eff5c87e4a1742ffda3d1ad4d802013f/packages/reva-api/infra/graphql/feasibility/feasibility.loaders.ts#L5-L9), [fixed source](https://github.com/betagouv/reva/blob/d3873974989da99649c86297d9ffea64a5b72b62/packages/reva-api/infra/graphql/feasibility/feasibility.loaders.ts#L5-L9), [database accessor](https://github.com/betagouv/reva/blob/d3873974989da99649c86297d9ffea64a5b72b62/packages/reva-api/infra/database/postgres/candidacies.ts), [lock](https://github.com/betagouv/reva/blob/d3873974989da99649c86297d9ffea64a5b72b62/package-lock.json), [tests](https://github.com/betagouv/reva/blob/d3873974989da99649c86297d9ffea64a5b72b62/packages/reva-api/infra/graphql/feasibility/feasibility.test.ts), [Apache-2.0](https://github.com/betagouv/reva/blob/d3873974989da99649c86297d9ffea64a5b72b62/LICENSE) |
| graphql/dataloader #294, **Level 4**, cost candidate | JS/Flow, package manifest 2.1.0. With capacity three, cache hits could close a batch before three distinct keys arrived. The fix removes the cache-hit-count constraint. The added JS regression checks seven occurrences, three distinct keys and one dispatch. Testing just the application callback on modern DataLoader substitutes away this defect. A future study would need both historical schedulers and matching cold-window assumptions. | [Issue](https://github.com/graphql/dataloader/issues/294), [PR and test](https://github.com/graphql/dataloader/pull/321), [parent](https://github.com/graphql/dataloader/blob/26136b0498493a5ce154ee5c294057eb93ecbe5b/src/index.js), [fix](https://github.com/graphql/dataloader/commit/3cd3a430bdb4f9ef2f7f265a29e93e0255277885), [MIT](https://github.com/graphql/dataloader/blob/3cd3a430bdb4f9ef2f7f265a29e93e0255277885/LICENSE) |
| graphql/dataloader #161, **Level 4**, outside contract | JS/Flow, package manifest 1.4.0. Disabling caching still allowed prime and clear operations to mutate a supplied map. The fix disables the cache object and guards these methods. The added test inspects the map before and after prime, clear and clearAll. A direct JS state assertion is appropriate. Caller values and cold read counts can both be correct. | [Issue](https://github.com/graphql/dataloader/issues/161), [PR and test](https://github.com/graphql/dataloader/pull/215), [parent](https://github.com/graphql/dataloader/blob/3c299741c63df36d64011eb43be246ea9f47bdfe/src/index.js), [fix](https://github.com/graphql/dataloader/commit/75217779730296c3ec16ea54e676933f80f1b4e1), [MIT](https://github.com/graphql/dataloader/blob/75217779730296c3ec16ea54e676933f80f1b4e1/LICENSE) |
| Matters Server #117, **Level 4**, corroborating case | TypeScript, Knex, declared dataloader ^1.4.0. The ID and UUID bulk accessors forwarded WHERE IN rows, then the patch realigned each result to the input. The fix commit contains no regression test. Its historical tree had no license/copying file and the pinned license endpoint returned 404. No Matters implementation was copied or executed. A future independent fixture could check both accessors. The PR links a discussion we did not access. | [PR](https://github.com/thematters/matters-server/pull/117), [parent](https://github.com/thematters/matters-server/blob/224def18635730cd93064fd4478e15e075081855/src/connectors/baseService.ts#L50), [fix](https://github.com/thematters/matters-server/commit/a999881f78f8bacc20e99b853c66cfc2014ba4ba), [historical tree](https://github.com/thematters/matters-server/tree/a999881f78f8bacc20e99b853c66cfc2014ba4ba) |

## Reproduction

From this checkout on Windows with Node 22, npm 10 and the locked dependencies available locally, run the following. The historical script builds the SDK, packs it, creates a fresh directory outside the repository, installs the archive and pinned dependencies offline with lifecycle scripts disabled, and checks expected process exits. On a machine with a cold cache, install the checkout's locked dependencies with npm first. No historical server, DB, upstream build or downloaded script is launched.

```powershell
npm.cmd ci
.\evaluation\historical\reproduce.ps1
npm.cmd run e2e
```

The standalone consumer retains the tarball and prints its location. From that directory the decisive commands are:

```sh
node experiment.mjs
npx --offline repopilot-check run parent --suite candidacy.mjs --large --private --save evidence/witness.json
npx --offline repopilot-check replay parent --suite candidacy.mjs --input evidence/witness.json
npx --offline repopilot-check compare corrected --suite candidacy.mjs --input evidence/witness.json
```

Expected exits are 0, 1, 1 and 0. Exact replay with the corrected adapter exits 2. In the local viewer opened by `npm run demo`, select **Import local observation** and choose the [failure](evidence/observation.json) or [fix comparison](evidence/comparison.json). Both imports passed in Chromium without outgoing requests. The [raw reduction](evidence/reduction.json) and [private witness](evidence/witness.json) contain only invented fixture values and serve different purposes from viewer reports.

## Evidence and trade-offs

The reviewed [extraction](upstream/resolver.mjs) keeps the original mapping, repository call and result association. The adapter supplies the query objects and projects the returned **actual** ID and status. Its oracle indexes an isolated fixture by the requested ID. PostgreSQL delivery is simulated by filtering a permutation. Real DataLoader 2.2.3 replaces Mercurius dispatch. Database rows, relation hydration, framework caching and production ordering frequencies were not reproduced. The author of the harness knew the patch. This is an AI-assisted local integration, with no upstream execution or maintainer involvement.

| Seed | Search cases to first failure, both | Original occurrences | Final, RepoPilot / fast-check | Executed shrink trials, RepoPilot / fast-check |
| ---: | ---: | ---: | ---: | ---: |
| 773 | 3 | 2 | 2 / 2 | 2 / 2 |
| 1847 | 1 | 2 | 2 / 2 | 2 / 3 |
| 4909 | 1 | 3 | 2 / 2 | 5 / 4 |

Each tool detected 6/6 faulty runs and flagged 0/6 corrected runs, with zero unresolved runs. These are three seeds repeated twice on **one bug**. Each tool evaluated all 16 cases per seed on the fix. All search inputs were paired. Per first repetition each tool used five faulty search cases and nine shrink trials in total. Both independently confirmed from fresh state. The equal search and reduction ceilings apply to concrete cases, not CPU time. Native fast-check shrinks the request representation and can change delivery. RepoPilot deletes occurrences while retaining a specific discrepancy. Similar final sizes do not imply identical guarantees. [Pre-scoring protocol](PROTOCOL.md) · [per-run records and controls](evidence/results.json)

The ordinary four-caller example passed on the parent when delivery matched the request. Reversing delivery exposed the defect immediately. The fix passed both examples. The separate CLI investigation reduced four callers to A and B. After B changed to decided, A received B's decided record and B received A's pending record. The parent and fix each made **one read per world against an allowance of one**. IDs alone reveal this historical bug even before intervention. Comparing projected values also matters for adapters that can return the requested ID with another row's value. There is no evidence that this fix improved database latency. Its per-ID linear search can do quadratic work in memory while the measured call count stays constant.

| Integration | Developer supplies | Diagnostic and replay |
| --- | --- | --- |
| Handwritten mixed-batch example | Inject a deterministic bulk read, create a fresh loader, assert ordered caller values and observed read count on a reversed request. One known regression needs no generator. | Direct expected/actual assertion. The example itself is a permanent replay. |
| fast-check | Same adapter and oracle, arbitrary for request and delivery, two worlds, read counter and comparison property. Our harness also saves observations and confirms the final witness. | Native shrinking, seed/path and concrete case. The harness supplies the per-world trace and runs the fix. |
| RepoPilot | A 44-line ESM suite including imports, fixture, identities, declarations, independent oracle, loader factory and backend projection. The SDK call is `investigate(suite, input, 16)`. | Built-in per-occurrence evidence, read budget, stable deletions, version-bound replay and comparison with the fixed adapter. |

The [comparison implementation](experiment.mjs) shows the bookkeeping each tool needs. The handwritten runner uses native DataLoader scheduling while the SDK controls dispatch explicitly. Both issue all loads in one window and obtain one read. No human setup time or speedup was measured. If the question is solely whether this known join works, the reversed-order example is sufficient. Repeated investigation across several independent lookups is the narrower use case for the SDK.

## Applicability and release decision

This section records the decision at the end of Olympus IV. The [current release ledger](../../docs/RELEASE.md) records the subsequent licensing decision and public deployment.

Use this protocol for stable independent keyed reads with a known oracle, legal delivery permutations and an injectable backend. A rank, an authorization-context change, a cache management side effect or a changing database snapshot requires a different property. A partial trace can reveal excess calls but cannot establish a complete cost pass. Cases with missing rows, duplicates or chunking were outside this historical score. Those have synthetic SDK coverage.

After scoring, we separately tested two callers requesting B and a caller requesting an absent ID. With caching enabled, duplicate B loads passed on both resolvers. With caching disabled, the parent returned one row for two occurrences and the SDK reported an execution error. An absent ID caused the same short-response error on the parent. The fixed resolver passed all three cases. Declaring partial instrumentation yielded inconclusive cost evidence, and declaring an unstable source yielded an invalid case on both revisions. These ten supplemental outcomes do not enter the detection or shrinking totals. [Inputs and results](evidence/edges.json)

**Ready for limited technical preview. Hold public distribution.** The existing package supports a reproducible local workflow. The project lacks an owner-selected distribution license, hosted CI was unobserved, and there is no evidence of independent developer adoption. Keep the SDK at 0.1.1. This work adds research, evidence and a viewer regression and makes no public API change. A second independently conducted integration would be more informative than additional generators. See the [release ledger and technical walkthrough](RELEASE.md).
