# Technical preview release ledger

Baseline dd5d0741d644cb60414ac27ba248b5e7170f9b03 on audit/lookup-verification. Source repository vanshikacs/Repopilot, default branch main. Owner selected Apache-2.0. Package candidate @vanshika22/repopilot-check 0.2.0 includes the Zod 4 migration.

- [x] Reconcile prior work and historical attribution.
- [x] Apply official license and prepare static-only hosting.
- [x] Verify tests, evaluation and independent package install on the release candidate.
- [ ] Push, observe hosted checks and merge.
- [ ] Publish and install from the public registry after npm account and scope verification.
- [x] Verify the static preview and run its public Chromium checks.

## Deployment and maintenance

The browser demo runs on Vercel Hobby in project `repopilot-preview`. The root `vercel.json` builds `npm run build:preview` and publishes only `web/dist`. It needs no environment variables. Source revision 000271542baf35d6bfedef5f0dbf3a46d8f1cb48 deployed as `dpl_CfvBUtJKHJwJqAKgZJoyc61FzUUg` and passed the live smoke check. [Public preview](https://repopilot-preview.vercel.app)

For future deployments, select the verified GitHub revision in the same project, wait for READY and run `node scripts/verify-preview.mjs https://repopilot-preview.vercel.app`. The check runs the demo, compares all three implementations, reduces and replays the failure, imports the distributed historical observation and checks mobile overflow. If a deployment fails, inspect the build logs, select the previous verified production deployment in the project's dashboard and rerun the same public check. The legacy server keeps request state in memory and can spawn a bounded first-party fixture. It remains a local workflow. No paid backend capacity or persistent single-process host was provisioned.

## Package and source checks

The owner authenticated as `vanshika22`. The registry showed no membership in the `repopilot` organization. Use the personal scope for release. The SDK supplies the public package entry, declarations, CLI, example and license. A major validator dependency migration prompted version 0.2.0. The Zod 4.6.7 lock removed the production advisory reported on 3.25.76. The development-inclusive audit reported ten advisory entries (four moderate, three high, three critical). Use development and test servers on trusted local machines. The public site serves only static build output. The SDK and static preview contain no development servers. [Advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)

Run `npm ci`, install Playwright Chromium and run `npm run verify` for a source release. Run `npm run package:smoke` to test the tarball outside the checkout. Use `evaluation/historical/reproduce.ps1` for the separate packed historical consumer. Compare all non-timing synthetic records and the historical inputs with the published baseline. Release only the verified archive, publish to the registry explicitly, install the exact version in a fresh ESM directory and exercise the SDK, binary, replay and fix comparison before tagging that revision. npm versions are immutable. For a defective version, deprecate it and publish a reviewed follow-up version.

The clean run passed 32 SDK, 203 server, 20 web, five research and five Chromium tests. All 1,512 synthetic records matched the prior non-timing fields. The prior Windows fixture subprocess termination remains unexplained. The legacy browser flow passed again during this release. The independent integration and Level 2 historical study support the scoped result in the [case study](../evaluation/historical/README.md). Independent adoption remains unverified.
