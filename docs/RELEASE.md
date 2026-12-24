# Technical preview release ledger

Baseline dd5d0741d644cb60414ac27ba248b5e7170f9b03 on audit/lookup-verification. Source repository vanshikacs/Repopilot, default branch main. Owner selected Apache-2.0. Published package @vanshika22/repopilot-check 0.2.0 includes the Zod 4 migration.

- [x] Reconcile prior work and historical attribution.
- [x] Apply official license and prepare static-only hosting.
- [x] Verify tests, evaluation and independent package install on the release candidate.
- [x] Push, observe hosted checks and merge.
- [x] Publish the owner-scoped archive and verify its registry metadata and integrity.
- [x] Verify a fresh by-name package installation from the public npm registry.
- [x] Verify the static preview and run its public Chromium checks.

## Deployment and maintenance

The browser demo runs on Vercel Hobby in project `repopilot-preview`. The root `vercel.json` builds `npm run build:preview` and publishes only `web/dist`. It needs no environment variables. Source revision 000271542baf35d6bfedef5f0dbf3a46d8f1cb48 deployed as `dpl_CfvBUtJKHJwJqAKgZJoyc61FzUUg` and passed the live smoke check. [Public preview](https://repopilot-preview.vercel.app)

For future deployments, select the verified GitHub revision in the same project, wait for READY and run `node scripts/verify-preview.mjs https://repopilot-preview.vercel.app`. The check runs the demo, compares all three implementations, reduces and replays the failure, imports the distributed historical observation and checks mobile overflow. If a deployment fails, inspect the build logs, select the previous verified production deployment in the project's dashboard and rerun the same public check. The legacy server keeps request state in memory and can spawn a bounded first-party fixture. It remains a local workflow. No paid backend capacity or persistent single-process host was provisioned.

## Package and source checks

The owner authenticated as `vanshika22`. The registry showed no membership in the `repopilot` organization. Use the personal scope for release. The SDK supplies the public package entry, declarations, CLI, example and license. A major validator dependency migration prompted version 0.2.0. The Zod 4.6.7 lock removed the production advisory reported on 3.25.76. The development-inclusive audit reported ten advisory entries (four moderate, three high, three critical). Use development and test servers on trusted local machines. The public site serves only static build output. The SDK and static preview contain no development servers. [Advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)

Run `npm ci`, install Playwright Chromium and run `npm run verify` for a source release. Run `npm run package:smoke` to test the tarball outside the checkout. Use `evaluation/historical/reproduce.ps1` for the separate packed historical consumer. Compare all non-timing synthetic records and the historical inputs with the published baseline. Release only the verified archive, publish to the registry explicitly, install the exact version in a fresh ESM directory and exercise the SDK, binary, replay and fix comparison before tagging that revision. npm versions are immutable. For a defective version, deprecate it and publish a reviewed follow-up version.

The clean run passed 32 SDK, 203 server, 20 web, five research and five Chromium tests. All 1,512 synthetic records matched the prior non-timing fields. The prior Windows fixture subprocess termination remains unexplained. The legacy browser flow passed again during this release. The independent integration and Level 2 historical study support the scoped result in the [case study](../evaluation/historical/README.md). Independent adoption remains unverified.

## Release evidence

Source and tag `v0.2.0` point to `a62e46080f8ade089f751e582ed30b1185a25c56` on main. The production deployment from that revision is `dpl_AMYRnFnmGoVVGVgpELVioyYjmhco`. Both PR checks and the main-branch check passed. The published prerelease includes the actual package archive. [Merged PR](https://github.com/vanshikacs/Repopilot/pull/1) · [Hosted main check](https://github.com/vanshikacs/Repopilot/actions/runs/51600359468) · [Public release](https://github.com/vanshikacs/Repopilot/releases/tag/v0.2.0)

The archive from two independent local builds and the anonymous GitHub download matched byte for byte (SHA-256 `4eec0b8a860a73761ec3ce6e6142d51f76fb3b4af25e86bb9ecf4d70c8387af0`). Its SHA-512 matches the public registry's dist.integrity. Installing the public GitHub release asset into an empty-cache project succeeded. The packaged TypeScript example compiled and ran. The passing, failing, replay and fix-comparison commands exited 0, 1, 1 and 0. During rollout npm returned publication success and advertised 0.2.0 as latest, but its canonical tarball initially returned HTTP 404 to anonymous downloads and a fresh npm install. The canonical npm tarball subsequently returned 200. A new consumer using an empty npm cache installed @vanshika22/repopilot-check@0.2.0 by name, compiled and ran its shipped TypeScript example and verified passing, failing, replay and compare CLI exits 0/1/1/0. The registry tarball matched the local and GitHub archives byte for byte. The npm website returned an automated-access HTTP 403 during review. Its public registry metadata supplied the README, exports, license, owner scope and dist-tag. No build provenance attestation was asserted. [Version metadata](https://registry.npmjs.org/@vanshika22%2frepopilot-check/0.2.0)

The final package identity was also tested from an offline packed consumer. The historical run regenerated the same recorded inputs, outcomes, edge controls and reduction trace. Two Windows verification attempts reported failures in the legacy fixture flow. Eight isolated patched fixture runs returned 9/9, a diagnostic server rerun passed 203/203, and a subsequent integrated verification passed. The evidence does not establish what terminated the earlier child. Failure messages now include the trusted fixture's redacted output or the failed evaluation case when available.

| Gate | Result | Evidence |
| --- | --- | --- |
| 1. Licensing | PASSED | Official Apache text in repository and installed SDK. Historical blob attribution and public bundle notices verified. |
| 2. Source baseline | PASSED | Olympus IV commit preserved, release PR merged and release commit tagged. |
| 3. Product correctness | PASSED | SDK regressions, live three-way comparison, bounded reduction and exact replay. |
| 4. Research integrity | PASSED | Full synthetic reconciliation and source-faithful Level 2 historical reproduction. |
| 5. Security and privacy | PASSED within public scope | Static site, deny-by-default network policy, inert imports, zero production npm advisories at audit time. Development advisories remain. |
| 6. Automated local checks | PASSED across attempts | Clean install, format, types, builds, tests, fixture control, evaluation, package smoke, diff check. Windows failures and retries recorded above. |
| 7. Installed artifact | PASSED | 20-file tarball, fresh ESM consumer, actual SDK, CLI and historical suite. |
| 8. GitHub and hosted CI | PASSED | Authorized PR merged after both checks. Hosted main check succeeded. |
| 9. Public npm | PASSED | Verified latest tag, digest, exact bytes, fresh by-name registry installation, compiled consumer and actual CLI after propagation. |
| 10. Frontend | PASSED | Production HTTPS alias verified on merged release revision. |
| 11. Backend hosting | NOT APPLICABLE to static preview | The local API and fixture flow were tested. No public API endpoint is advertised. |
| 12. Public end to end | PASSED | Live Chromium checks on production. Comparison, replay, historical import, mobile width and zero post-load network activity. |
| 13. Documentation | PASSED | Actual release link, tested install and CLI, attribution, contribution and security guidance, historical limits. |
| 14. GitHub release | PASSED | Verified public prerelease and downloadable archive pinned to the tagged commit. |

For a short demonstration, change Bilal's status, compare the three implementations, then expand to four registrations, reduce to two and replay. The [technical walkthrough and résumé bullet candidates](../evaluation/historical/RELEASE.md#technical-walkthrough) explain the oracle, the historical resolver and the competitive baseline. Packaging, hosted CI and static deployment are independently verifiable additions to that engineering record.
