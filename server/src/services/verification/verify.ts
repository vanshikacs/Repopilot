import { createHash, randomUUID } from 'node:crypto';
import type { Config } from '../../config.js';
import { basename } from '../../lib/paths.js';
import type { Snapshot } from '../../types.js';
import type { PatchRecord } from '../patch/patchService.js';
import type { RunResult, TestRunner } from './runner.js';
import { classifyTrust, loadTrustedTrees, snapshotTree, type FileTree, type TrustLabel } from './trusted.js';

export type VerificationStatus = 'not_checked' | 'static_failed' | 'static_passed' | 'tests_passed' | 'tests_failed' | 'incomplete' | 'unavailable';

export interface StaticCheck {
  id: string;
  label: string;
  status: 'pass' | 'fail' | 'skip';
  detail: string;
}

export interface ExecutionInfo {
  /** Whether tests could be executed for this patch under the safety policy. */
  available: boolean;
  requested: boolean;
  reason?: string;
  trust?: TrustLabel;
  baseline?: RunResult;
  patched?: RunResult;
  /** True only when the baseline had failing tests and the patched run passed everything. */
  fixDemonstrated?: boolean;
}

export interface VerificationResult {
  id: string;
  patchId: string;
  contentBinding?: string;
  status: VerificationStatus;
  staticChecks: StaticCheck[];
  testPlan: { commands: string[]; relatedTests: string[]; notes: string[] };
  execution: ExecutionInfo;
  limitations: string[];
  ranAt: string;
  summary: string;
}

/** Pure mapping from evidence to a status. Tested directly. */
export function deriveStatus(staticChecks: StaticCheck[], execution: Pick<ExecutionInfo, 'available' | 'requested' | 'patched'>): VerificationStatus {
  if (staticChecks.some((c) => c.status === 'fail')) return 'static_failed';
  if (!execution.available || !execution.requested) return 'static_passed';
  const run = execution.patched;
  if (!run || run.timedOut || run.exitCode === null || run.tests.total === 0) return 'incomplete';
  return run.exitCode === 0 && run.tests.fail === 0 ? 'tests_passed' : 'tests_failed';
}

export function describeStatus(status: VerificationStatus): string {
  switch (status) {
    case 'tests_passed': return 'Tests passed (executed)';
    case 'tests_failed': return 'Tests failed (executed)';
    case 'static_passed': return 'Static checks passed — tests were NOT run';
    case 'static_failed': return 'Static checks failed';
    case 'incomplete': return 'Verification incomplete';
    case 'unavailable': return 'Verification unavailable';
    default: return 'Not checked';
  }
}

function relatedTestFiles(snapshot: Snapshot, changed: string[]): string[] {
  const reverse = new Map<string, Set<string>>();
  for (const e of snapshot.imports) {
    if (e.status !== 'resolved' || !e.to) continue;
    (reverse.get(e.to) ?? reverse.set(e.to, new Set()).get(e.to)!).add(e.from);
  }
  const seen = new Set(changed);
  let frontier = [...changed];
  for (let hop = 0; hop < 3; hop++) {
    const next: string[] = [];
    for (const cur of frontier) for (const parent of reverse.get(cur) ?? []) if (!seen.has(parent)) { seen.add(parent); next.push(parent); }
    frontier = next;
  }
  return [...seen].filter((p) => snapshot.files[p]?.kind === 'test').sort();
}

function suggestedCommands(snapshot: Snapshot): string[] {
  const cmds: string[] = [];
  for (const f of Object.values(snapshot.files)) {
    const b = basename(f.path);
    if (b === 'package.json' && !f.path.includes('/')) {
      try {
        const scripts = (JSON.parse(f.content) as { scripts?: Record<string, string> }).scripts ?? {};
        if (scripts.test) cmds.push(`npm test   # runs: ${scripts.test}`);
      } catch { /* ignore malformed manifest */ }
    }
    if ((b === 'pyproject.toml' || b === 'requirements.txt') && /pytest/i.test(f.content)) cmds.push('pytest');
    if (b === 'Cargo.toml') cmds.push('cargo test');
    if (b === 'go.mod') cmds.push('go test ./...');
  }
  return [...new Set(cmds)];
}

export interface VerifyDeps {
  config: Config;
  runner: TestRunner;
}

/** Bind the observed snapshot and proposed file contents even if an in-memory record is replaced. */
export function contentBinding(snapshot: Snapshot, patch: PatchRecord): string {
  const files=Object.keys(snapshot.files).sort().map(path=>[path,snapshot.files[path]!.content]);
  return createHash('sha256').update(JSON.stringify([snapshot.cacheKey,snapshot.commitSha,files,patch.id,patch.diff,patch.files.map(f=>[f.path,f.newContent])])).digest('hex');
}

export async function verifyPatch(snapshot: Snapshot, patch: PatchRecord, execute: boolean, deps: VerifyDeps): Promise<VerificationResult> {
  const staticChecks: StaticCheck[] = patch.validation.checks.map((c) => ({ id: c.id, label: c.label, status: c.status, detail: c.detail }));
  const changed = patch.files.map((f) => f.path);
  const related = relatedTestFiles(snapshot, changed);
  const commands = suggestedCommands(snapshot);
  const touchesTests = patch.files.some((f) => snapshot.files[f.path]?.kind === 'test' || /(^|\/)(tests?|__tests__)\//.test(f.path));

  staticChecks.push({
    id: 'related-tests',
    label: 'Existing tests cover the changed files',
    status: related.length ? 'pass' : 'skip',
    detail: related.length ? `Tests that (transitively) import the changed files: ${related.join(', ')}.` : 'No test file importing the changed files was found by static import analysis. This does not mean no tests exist.'
  });
  staticChecks.push({
    id: 'patch-touches-tests',
    label: 'Patch adds or updates tests',
    status: touchesTests ? 'pass' : 'skip',
    detail: touchesTests ? 'The patch includes test changes.' : 'The patch changes source only; it relies on existing tests.'
  });

  const execution: ExecutionInfo = { available: false, requested: execute };
  const limitations = [
    'Static checks confirm the diff is well-formed and applies cleanly; they do not show the change is correct.',
    'Even when tests pass, that is evidence about the tests that exist, not proof of complete correctness.'
  ];

  if (!execute) {
    execution.reason = 'Test execution was not requested.';
  } else if (snapshot.source !== 'fixture') {
    execution.reason = 'Code from live repositories is never executed on the RepoPilot server, and no isolated sandbox is available in this deployment. Run the suggested commands locally after reviewing the patch.';
  } else if (!deps.config.allowFixtureExecution) {
    execution.reason = 'Fixture test execution is disabled (ALLOW_FIXTURE_EXECUTION=false).';
  } else {
    const trusted = await loadTrustedTrees(deps.config);
    const original: FileTree = snapshotTree(snapshot);
    const patchedTree: FileTree = { ...original };
    for (const f of patch.files) patchedTree[f.path] = f.newContent;
    const baselineTrust = classifyTrust(original, trusted);
    const patchedTrust = classifyTrust(patchedTree, trusted);
    if (!baselineTrust) {
      execution.reason = 'The snapshot does not match the bundled fixture, so it is not treated as trusted code and is not executed.';
    } else if (!patchedTrust) {
      execution.reason = 'This patch produces code that differs from the bundled fixture and the shipped reference fix. It is untrusted (possibly AI-generated) code, and no isolated sandbox is available, so tests were not executed. Static checks only.';
    } else {
      execution.available = true;
      execution.trust = patchedTrust;
      execution.baseline = await deps.runner.run(original, 'baseline');
      execution.patched = await deps.runner.run(patchedTree, 'patched');
      limitations.push('Tests ran in a throwaway temp directory using a trusted, byte-identical copy of first-party code. This is not a sandbox and is not used for untrusted repositories.');
    }
  }

  if (execution.available && execution.baseline && execution.patched) {
    execution.fixDemonstrated = !execution.baseline.timedOut && execution.baseline.exitCode === 1 && execution.baseline.tests.fail > 0 && !execution.patched.timedOut && execution.patched.exitCode === 0 && execution.patched.tests.fail === 0 && execution.patched.tests.pass === execution.baseline.tests.total;
  }

  const status = deriveStatus(staticChecks, execution);
  const summary = (() => {
    if (status === 'tests_passed' && execution.baseline && execution.patched) {
      return `Before the patch: ${execution.baseline.tests.pass}/${execution.baseline.tests.total} passing (${execution.baseline.tests.fail} failing). After: ${execution.patched.tests.pass}/${execution.patched.tests.total} passing.`;
    }
    if (status === 'tests_failed' && execution.patched) return `After the patch: ${execution.patched.tests.fail} of ${execution.patched.tests.total} tests failing.`;
    if (status === 'static_passed') return `Static checks passed. Tests were not run: ${execution.reason ?? 'execution unavailable'}`;
    if (status === 'static_failed') return 'One or more static checks failed; the patch was not executed.';
    return describeStatus(status);
  })();

  return {
    id: randomUUID(),
    contentBinding: contentBinding(snapshot, patch),
    patchId: patch.id,
    status,
    staticChecks,
    testPlan: {
      commands,
      relatedTests: related,
      notes: commands.length ? ['Suggested commands come from project files. RepoPilot has not run them unless an execution result is shown below.'] : ['No standard test command was detected from project files.']
    },
    execution,
    limitations,
    ranAt: new Date().toISOString(),
    summary
  };
}
