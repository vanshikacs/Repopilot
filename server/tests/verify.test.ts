import { beforeAll, describe, expect, it } from 'vitest';
import { describeTesting, buildDraft } from '../src/services/contributions/draft.js';
import { referencePatch, type PatchRecord } from '../src/services/patch/patchService.js';
import { validateUnifiedDiff } from '../src/services/patch/diff.js';
import { parseTap, TrustedNodeTestRunner, type RunResult, type TestRunner } from '../src/services/verification/runner.js';
import { classifyTrust, loadTrustedTrees, snapshotTree } from '../src/services/verification/trusted.js';
import { deriveStatus, verifyPatch, type StaticCheck } from '../src/services/verification/verify.js';
import type { Snapshot } from '../src/types.js';
import { fixtureSnapshot, fakeSnapshot } from './snapshotHelper.js';
import { SAMPLE_REPO, testConfig } from './helpers.js';

const config = testConfig();
let snap: Snapshot;
beforeAll(async () => { snap = await fixtureSnapshot(); });

const pass: StaticCheck = { id: 'a', label: 'a', status: 'pass', detail: '' };
const fail: StaticCheck = { id: 'b', label: 'b', status: 'fail', detail: '' };
const run = (o: Partial<RunResult> = {}): RunResult => ({ label: 'patched', command: 'x', exitCode: 0, signal: null, timedOut: false, durationMs: 1, tests: { total: 3, pass: 3, fail: 0 }, failures: [], outputExcerpt: '', outputTruncated: false, ...o });

/** A runner that records calls and fails the test if it is ever used when it must not be. */
class SpyRunner implements TestRunner {
  calls = 0;
  constructor(private results: RunResult[] = [run({ label: 'baseline', exitCode: 1, tests: { total: 3, pass: 2, fail: 1 } }), run()]) {}
  async run(): Promise<RunResult> { return this.results[Math.min(this.calls++, this.results.length - 1)]!; }
}

describe('deriveStatus (pure evidence → status mapping)', () => {
  it.each([
    ['failed static check wins even if tests would run', [fail], { available: true, requested: true, patched: run() }, 'static_failed'],
    ['not requested → static only', [pass], { available: true, requested: false, patched: undefined }, 'static_passed'],
    ['unavailable → static only, never "tests_passed"', [pass], { available: false, requested: true, patched: undefined }, 'static_passed'],
    ['available but no patched run → incomplete', [pass], { available: true, requested: true, patched: undefined }, 'incomplete'],
    ['timed out → incomplete', [pass], { available: true, requested: true, patched: run({ timedOut: true, exitCode: null }) }, 'incomplete'],
    ['zero tests ran → incomplete (not a pass)', [pass], { available: true, requested: true, patched: run({ tests: { total: 0, pass: 0, fail: 0 } }) }, 'incomplete'],
    ['exit 0 and no failures → tests_passed', [pass], { available: true, requested: true, patched: run() }, 'tests_passed'],
    ['failures → tests_failed', [pass], { available: true, requested: true, patched: run({ exitCode: 1, tests: { total: 3, pass: 2, fail: 1 } }) }, 'tests_failed'],
    ['exit 0 but failures reported → tests_failed', [pass], { available: true, requested: true, patched: run({ tests: { total: 3, pass: 2, fail: 1 } }) }, 'tests_failed']
  ] as const)('%s', (_n, checks, exec, expected) => {
    expect(deriveStatus([...checks], exec)).toBe(expected);
  });
});

describe('parseTap', () => {
  const sample = `TAP version 13
# Subtest: ok one
ok 1 - ok one
  ---
  duration_ms: 0.5
  ...
# Subtest: bad one
not ok 2 - bad one
  ---
  duration_ms: 1.5
  type: 'test'
  location: '/tmp/w/tests/a.test.js:6:1'
  failureType: 'testCodeFailure'
  error: |-
    value should persist
    
    false !== true
    
  code: 'ERR_ASSERTION'
  stack: |-
    TestContext.<anonymous> (file:///tmp/w/tests/a.test.js:18:10)
    Test.run (node:internal/test_runner/test:1047:25)
  ...
1..2
# tests 2
# suites 0
# pass 1
# fail 1
# cancelled 0
`;
  it('extracts counts, message and the failing assertion line relative to the work dir', () => {
    const r = parseTap(sample, '/tmp/w');
    expect(r.tests).toEqual({ total: 2, pass: 1, fail: 1 });
    expect(r.failures).toEqual([{ name: 'bad one', message: 'value should persist — false !== true', location: { path: 'tests/a.test.js', line: 18 } }]);
  });
  it('never leaks absolute paths when the work dir is unknown', () => {
    expect(parseTap(sample).failures[0]!.location).toBeUndefined();
  });
  it('reports zeros for empty output', () => {
    expect(parseTap('')).toEqual({ tests: { total: 0, pass: 0, fail: 0 }, failures: [] });
  });
});

describe('execution policy', () => {
  it('only byte-identical first-party trees are trusted', async () => {
    const trusted = await loadTrustedTrees(config);
    expect(classifyTrust(snapshotTree(snap), trusted)).toBe('bundled-fixture');
    const mutated = { ...snapshotTree(snap), 'src/storage.js': snap.files['src/storage.js']!.content + '\n// evil\n' };
    expect(classifyTrust(mutated, trusted)).toBeNull();
    expect(trusted.referencePatched).not.toBeNull();
    expect(classifyTrust(trusted.referencePatched!, trusted)).toBe('bundled-fixture-with-reference-patch');
  });

  it('executes the trusted fixture with the reference patch (spy runner)', async () => {
    const patch = await referencePatch(snap, config);
    const runner = new SpyRunner();
    const v = await verifyPatch(snap, patch, true, { config, runner });
    expect(runner.calls).toBe(2);
    expect(v.status).toBe('tests_passed');
    expect(v.execution.fixDemonstrated).toBe(true);
  });

  it('NEVER executes an AI-style patch that differs from the trusted trees, and says so', async () => {
    const aiDiff = '--- a/src/storage.js\n+++ b/src/storage.js\n@@ -6,7 +6,8 @@ export function createStorage(backend) {\n     save(tasks) {\n       const serialisable = tasks.map((task) => ({\n         id: task.id,\n-        title: task.title\n+        title: task.title,\n+        completed: Boolean(task.completed)\n       }));\n       backend.setItem(STORAGE_KEY, JSON.stringify(serialisable));\n     },\n';
    const validation = validateUnifiedDiff(aiDiff, snap, config.limits);
    expect(validation.ok).toBe(true);
    const patch: PatchRecord = { ...(await referencePatch(snap, config)), origin: 'ai', diff: aiDiff, files: validation.files, validation };
    const runner = new SpyRunner();
    const v = await verifyPatch(snap, patch, true, { config, runner });
    expect(runner.calls).toBe(0);
    expect(v.status).toBe('static_passed');
    expect(v.execution.available).toBe(false);
    expect(v.execution.reason).toMatch(/untrusted/i);
    expect(v.summary).toMatch(/not run/i);
  });

  it('NEVER executes live repository code', async () => {
    const live = await fakeSnapshot(SAMPLE_REPO);
    const diff = '--- a/src/notes.js\n+++ b/src/notes.js\n@@ -1,3 +1,3 @@\n export function createNote(title) {\n-  return { id: 1, title };\n+  return { id: 2, title };\n }\n';
    const validation = validateUnifiedDiff(diff, live, config.limits);
    expect(validation.ok).toBe(true);
    const patch: PatchRecord = { ...(await referencePatch(snap, config)), origin: 'ai', diff, files: validation.files, validation };
    const runner = new SpyRunner();
    const v = await verifyPatch(live, patch, true, { config, runner });
    expect(runner.calls).toBe(0);
    expect(v.status).toBe('static_passed');
    expect(v.execution.reason).toMatch(/never executed/i);
    expect(v.testPlan.commands.join(' ')).toMatch(/npm test/);
    expect(v.testPlan.relatedTests).toContain('tests/notes.test.js');
  });

  it('respects ALLOW_FIXTURE_EXECUTION=false and execute=false', async () => {
    const patch = await referencePatch(snap, config);
    const off = testConfig({ ALLOW_FIXTURE_EXECUTION: 'false' });
    const r1 = new SpyRunner();
    expect((await verifyPatch(snap, patch, true, { config: off, runner: r1 })).status).toBe('static_passed');
    const r2 = new SpyRunner();
    expect((await verifyPatch(snap, patch, false, { config, runner: r2 })).status).toBe('static_passed');
    expect(r1.calls + r2.calls).toBe(0);
  });
});

describe('REAL execution of the bundled fixture (spawns node --test in a temp dir)', () => {
  it('reproduces the documented bug, then shows the reference fix passing', async () => {
    const patch = await referencePatch(snap, config);
    const v = await verifyPatch(snap, patch, true, { config, runner: new TrustedNodeTestRunner() });
    const ex = v.execution;
    expect(ex.available).toBe(true);
    expect(ex.baseline!.exitCode).toBe(1);
    const total=ex.baseline!.tests.total;
    expect(total).toBeGreaterThan(1);
    expect(ex.baseline!.tests).toEqual({total,pass:total-1,fail:1});
    expect(ex.baseline!.failures[0]!.name).toMatch(/completed state survives a reload/);
    expect(ex.baseline!.failures[0]!.location).toEqual({ path: 'tests/persistence.test.js', line: 19 });
    expect(ex.patched!.exitCode, ex.patched!.outputExcerpt).toBe(0);
    expect(ex.patched!.tests).toEqual({total,pass:total,fail:0});
    expect(ex.fixDemonstrated).toBe(true);
    expect(v.status).toBe('tests_passed');
    expect(ex.baseline!.outputExcerpt).not.toMatch(/repopilot-run-/); // temp dir path is redacted
  }, 60_000);

  it('kills runaway processes at the timeout and reports incomplete, not a pass', async () => {
    const runner = new TrustedNodeTestRunner(1500);
    const result = await runner.run({ 'package.json': '{"type":"module"}', 'tests/hang.test.js': "import test from 'node:test';\ntest('hang', () => new Promise(() => setInterval(() => {}, 1000)));\n" }, 'baseline');
    expect(result.timedOut).toBe(true);
    expect(deriveStatus([pass], { available: true, requested: true, patched: result })).toBe('incomplete');
  }, 30_000);

  it('does not pass application secrets to the test process', async () => {
    process.env.REPOPILOT_TEST_SECRET = 'super-secret-value';
    try {
      const result = await new TrustedNodeTestRunner().run({
        'package.json': '{"type":"module"}',
        'tests/env.test.js': "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('no secrets in env', () => assert.equal(process.env.REPOPILOT_TEST_SECRET, undefined));\n"
      }, 'baseline');
      expect(result.tests).toEqual({ total: 1, pass: 1, fail: 0 });
    } finally {
      delete process.env.REPOPILOT_TEST_SECRET;
    }
  }, 30_000);
});

describe('contribution draft honesty', () => {
  it('says tests were NOT run when there is no verification', async () => {
    const patch = await referencePatch(snap, config);
    const text = describeTesting(undefined, patch).join('\n');
    expect(text).toMatch(/Not verified/);
    expect(text).not.toMatch(/passed/i);
  });
  it('says tests were NOT run for static-only verification and never claims a pass', async () => {
    const patch = await referencePatch(snap, config);
    const v = await verifyPatch(snap, patch, false, { config, runner: new SpyRunner() });
    const draft = buildDraft({ kind: 'pull_request', snapshot: snap, patch, verification: v });
    expect(draft.body).toMatch(/\*\*not run\*\*/);
    expect(draft.body).not.toMatch(/Tests passed/);
    expect(draft.verificationLabel).toMatch(/NOT run/);
  });
  it('AI polish cannot change the testing section', async () => {
    const patch = await referencePatch(snap, config);
    const draft = buildDraft({ kind: 'pull_request', snapshot: snap, patch, polish: { title: 'All tests pass!', summary: 'All tests pass, verified.', motivation: 'Tested thoroughly.' } });
    expect(draft.body).toMatch(/Testing performed\n.*Not verified/s);
    expect(draft.aiPolished).toBe(true);
  });
  it('warns when the draft is based on the demo fixture or an AI patch', async () => {
    const patch = await referencePatch(snap, config);
    const draft = buildDraft({ kind: 'issue', snapshot: snap, patch: { ...patch, origin: 'ai' } });
    expect(draft.warnings.join(' ')).toMatch(/demo fixture/);
    expect(draft.warnings.join(' ')).toMatch(/generated by AI/);
  });
});
