import type { Config } from '../../config.js';
import { FixtureProvider } from '../github/fixtureProvider.js';
import { buildSnapshot } from '../analysis/analyze.js';
import { buildFactsOverview } from '../analysis/overview.js';
import { retrieveForQuestion } from '../ai/tasks.js';
import { rankFiles, retrieve } from '../retrieval/retrieve.js';
import { validateReference } from '../retrieval/references.js';
import { referencePatch } from '../patch/patchService.js';
import { validateUnifiedDiff } from '../patch/diff.js';
import { verifyPatch } from '../verification/verify.js';
import type { TestRunner } from '../verification/runner.js';
import { reproduceBaseline } from '../verification/reproduce.js';

export interface EvalCase {
  id: string;
  category: 'retrieval' | 'references' | 'patch' | 'execution';
  description: string;
  expected: string;
  observed: string;
  status: 'pass' | 'fail' | 'skipped';
  durationMs: number;
}

export interface EvalReport {
  ranAt: string;
  target: 'bundled demo fixture';
  cases: EvalCase[];
  summary: { total: number; pass: number; fail: number; skipped: number };
  notes: string[];
}

async function timed<T>(fn: () => Promise<T> | T): Promise<{ value: T; ms: number }> {
  const s = performance.now();
  const value = await fn();
  return { value, ms: Math.round(performance.now() - s) };
}

/**
 * Runs a small, fixed evaluation set against the bundled fixture and reports what actually happened.
 * Every row is a real check; misses are reported as failures, not hidden.
 */
export async function runEvaluation(deps: { config: Config; runner: TestRunner; includeExecution: boolean; aiConfigured: boolean }): Promise<EvalReport> {
  const { config } = deps;
  const { snapshot } = await buildSnapshot(new FixtureProvider(config.fixtureDir), 'repopilot-demo', 'task-manager', config);
  const facts = buildFactsOverview(snapshot);
  const cases: EvalCase[] = [];

  const retrievalCases: Array<{ id: string; q: string; expect: string; k: number; mode: 'chat' | 'diagnose' }> = [
    { id: 'R1', q: 'Where is the completed flag saved to storage?', expect: 'src/storage.js', k: 3, mode: 'chat' },
    { id: 'R2', q: 'How are tasks rendered as HTML?', expect: 'src/TaskItem.js', k: 3, mode: 'chat' },
    { id: 'R3', q: 'Where does the application start?', expect: 'src/index.js', k: 3, mode: 'chat' },
    { id: 'R4', q: 'Which file adds a new task to the list?', expect: 'src/taskList.js', k: 3, mode: 'chat' },
    { id: 'R5', q: 'A task marked completed shows as incomplete after I refresh the page', expect: 'src/storage.js', k: 5, mode: 'diagnose' },
    { id: 'R6', q: 'completed flag should persist across reloads AssertionError tests/persistence.test.js', expect: 'src/storage.js', k: 3, mode: 'diagnose' }
  ];
  for (const rc of retrievalCases) {
    const { value, ms } = await timed(() => {
      const hits = rc.mode === 'chat' ? retrieveForQuestion(snapshot, facts, rc.q) : retrieve(snapshot, rc.q, { topK: 8, preferTests: true, docWeight: 0.6, expandImports: 2 });
      return rankFiles(hits).map((f) => f.path);
    });
    const rank = value.indexOf(rc.expect) + 1;
    cases.push({
      id: rc.id,
      category: 'retrieval',
      description: `${rc.mode === 'chat' ? 'Ask the Repo' : 'Diagnosis retrieval'}: “${rc.q}”`,
      expected: `${rc.expect} in the top ${rc.k} files`,
      observed: rank ? `${rc.expect} ranked #${rank} (top 3: ${value.slice(0, 3).join(', ')})` : `${rc.expect} not retrieved (top 3: ${value.slice(0, 3).join(', ')})`,
      status: rank && rank <= rc.k ? 'pass' : 'fail',
      durationMs: ms
    });
  }

  const refChecks: Array<{ id: string; desc: string; ref: { path: string; startLine?: number; endLine?: number }; expectVerified: boolean }> = [
    { id: 'V1', desc: 'A real file and line range is verified', ref: { path: 'src/storage.js', startLine: 5, endLine: 12 }, expectVerified: true },
    { id: 'V2', desc: 'A fabricated file path is not verified', ref: { path: 'src/doesNotExist.js', startLine: 1 }, expectVerified: false },
    { id: 'V3', desc: 'A line range beyond the end of the file is not verified', ref: { path: 'src/storage.js', startLine: 900, endLine: 905 }, expectVerified: false },
    { id: 'V4', desc: 'A path-traversal reference is not verified', ref: { path: '../../etc/passwd', startLine: 1 }, expectVerified: false }
  ];
  for (const rc of refChecks) {
    const { value, ms } = await timed(() => validateReference(snapshot, rc.ref));
    cases.push({ id: rc.id, category: 'references', description: rc.desc, expected: `verified=${rc.expectVerified}`, observed: `verified=${value.verified}`, status: value.verified === rc.expectVerified ? 'pass' : 'fail', durationMs: ms });
  }

  const ref = await timed(async () => referencePatch(snapshot, config));
  cases.push({ id: 'P1', category: 'patch', description: 'The shipped reference patch parses and applies cleanly to the fixture', expected: 'all static checks pass', observed: `${ref.value.validation.checks.filter((c) => c.status === 'pass').length}/${ref.value.validation.checks.length} checks passed`, status: ref.value.validation.ok ? 'pass' : 'fail', durationMs: ref.ms });

  const garbage = await timed(() => validateUnifiedDiff('this is not a diff', snapshot, config.limits));
  cases.push({ id: 'P2', category: 'patch', description: 'A malformed diff is rejected', expected: 'validation fails', observed: garbage.value.ok ? 'accepted' : `rejected: ${garbage.value.problems[0] ?? ''}`, status: garbage.value.ok ? 'fail' : 'pass', durationMs: garbage.ms });

  const traversal = await timed(() => validateUnifiedDiff('--- a/../../etc/passwd\n+++ b/../../etc/passwd\n@@ -1,1 +1,1 @@\n-x\n+y\n', snapshot, config.limits));
  cases.push({ id: 'P3', category: 'patch', description: 'A diff targeting a path outside the repository is rejected', expected: 'validation fails', observed: traversal.value.ok ? 'accepted' : `rejected: ${traversal.value.problems[0] ?? ''}`, status: traversal.value.ok ? 'fail' : 'pass', durationMs: traversal.ms });

  const wrongContext = await timed(() => validateUnifiedDiff('--- a/src/storage.js\n+++ b/src/storage.js\n@@ -1,3 +1,3 @@\n this context line is not in the file\n-neither is this one\n+replacement\n and this is also invented\n', snapshot, config.limits));
  cases.push({ id: 'P4', category: 'patch', description: 'A diff whose context does not match the real file is rejected', expected: 'validation fails', observed: wrongContext.value.ok ? 'accepted' : `rejected: ${wrongContext.value.problems[0] ?? ''}`, status: wrongContext.value.ok ? 'fail' : 'pass', durationMs: wrongContext.ms });

  if (deps.includeExecution && config.allowFixtureExecution) {
    const repro = await timed(() => reproduceBaseline(snapshot, { config, runner: deps.runner }));
    const failing = repro.value.available ? repro.value.run.tests.fail : -1;
    cases.push({ id: 'E1', category: 'execution', description: 'Running the unpatched fixture tests reproduces the documented bug (real test run)', expected: '≥1 failing test', observed: repro.value.available ? `${repro.value.run.tests.pass}/${repro.value.run.tests.total} passing, ${failing} failing` : `unavailable: ${repro.value.reason}`, status: repro.value.available && failing >= 1 ? 'pass' : 'fail', durationMs: repro.ms });

    const ver = await timed(() => verifyPatch(snapshot, ref.value, true, { config, runner: deps.runner }));
    const ex = ver.value.execution;
    cases.push({
      id: 'E2',
      category: 'execution',
      description: 'The reference patch makes every fixture test pass (real test run, before vs after)',
      expected: 'status tests_passed and previously failing test now passes',
      observed: ex.available && ex.patched ? `status ${ver.value.status}; after patch ${ex.patched.tests.pass}/${ex.patched.tests.total} passing; fixDemonstrated=${ex.fixDemonstrated}` : `unavailable: ${ex.reason}`,
      status: ver.value.status === 'tests_passed' && ex.fixDemonstrated ? 'pass' : 'fail',
      durationMs: ver.ms
    });
  } else {
    for (const [id, d] of [['E1', 'Unpatched fixture tests reproduce the bug'], ['E2', 'Reference patch makes the fixture tests pass']] as const) {
      cases.push({ id, category: 'execution', description: d, expected: 'real test run', observed: 'skipped: execution not requested or disabled', status: 'skipped', durationMs: 0 });
    }
  }

  const summary = { total: cases.length, pass: cases.filter((c) => c.status === 'pass').length, fail: cases.filter((c) => c.status === 'fail').length, skipped: cases.filter((c) => c.status === 'skipped').length };
  return {
    ranAt: new Date().toISOString(),
    target: 'bundled demo fixture',
    cases,
    summary,
    notes: [
      'These are automated checks on one small fixture repository. They show the pipeline behaves as designed on this case; they do not measure accuracy on real-world repositories.',
      'Retrieval was tuned while the fixture was built, so retrieval results are optimistic. Misses are reported as failures.',
      deps.aiConfigured ? 'An AI provider is configured, but this evaluation does not call it: AI answer quality is NOT evaluated here.' : 'No AI provider is configured, so AI answer quality is NOT evaluated.'
    ]
  };
}
