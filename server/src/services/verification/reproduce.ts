import type { Config } from '../../config.js';
import type { Snapshot } from '../../types.js';
import type { RunResult, TestRunner } from './runner.js';
import { classifyTrust, loadTrustedTrees, snapshotTree } from './trusted.js';

export type Reproduction =
  | { available: true; run: RunResult }
  | { available: false; reason: string };

/**
 * Run the project's tests UNPATCHED to observe the reported failure for real. Only the bundled fixture
 * (byte-identical to first-party code) is ever executed; live repositories never are.
 */
export async function reproduceBaseline(snapshot: Snapshot, deps: { config: Config; runner: TestRunner }): Promise<Reproduction> {
  if (snapshot.source !== 'fixture') {
    return { available: false, reason: 'Live repository code is never executed on the RepoPilot server. Reproduce the problem locally and paste the error output into the report.' };
  }
  if (!deps.config.allowFixtureExecution) return { available: false, reason: 'Fixture test execution is disabled (ALLOW_FIXTURE_EXECUTION=false).' };
  const trusted = await loadTrustedTrees(deps.config);
  if (!classifyTrust(snapshotTree(snapshot), trusted)) return { available: false, reason: 'The snapshot does not match the bundled fixture, so it is not executed.' };
  return { available: true, run: await deps.runner.run(snapshotTree(snapshot), 'baseline') };
}
