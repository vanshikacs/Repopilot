import type { Express } from 'express';
import { createApp, createDefaultDeps, type AppDeps } from '../src/app.js';
import { loadConfig, type Config } from '../src/config.js';
import { Semaphore } from '../src/lib/concurrency.js';
import { AppError } from '../src/lib/errors.js';
import { clearSnapshotCache } from '../src/services/analysis/analyze.js';
import type { AIProvider, CompletionRequest, CompletionResult } from '../src/services/ai/provider.js';
import type { RepoProvider } from '../src/services/github/provider.js';
import type { RepoMeta, TreeEntry } from '../src/types.js';
import { WorkspaceStore } from '../src/store.js';

export function testConfig(env: Record<string, string> = {}): Config {
  return loadConfig({ LOG_REQUESTS: 'false', RATE_LIMIT_PER_MINUTE: '10000', HEAVY_RATE_LIMIT_PER_MINUTE: '1000', ...env } as NodeJS.ProcessEnv);
}

/** Scripted AI provider: each call consumes the next scripted reply (a string or a function that may throw). */
export class MockAI implements AIProvider {
  readonly name = 'mock';
  readonly model = 'mock-model';
  readonly configured: boolean;
  calls: CompletionRequest[] = [];
  constructor(private script: Array<string | ((req: CompletionRequest) => string)> = [], configured = true) {
    this.configured = configured;
  }
  push(...items: Array<string | ((req: CompletionRequest) => string)>) { this.script.push(...items); }
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.calls.push(req);
    const next = this.script.shift();
    if (next === undefined) throw new AppError('AI_UNAVAILABLE', 'mock: no scripted reply');
    const text = typeof next === 'function' ? next(req) : next;
    return { text, model: this.model, latencyMs: 1 };
  }
}

export class UnconfiguredAI implements AIProvider {
  readonly name = 'mock';
  readonly model = null;
  readonly configured = false;
  async complete(): Promise<CompletionResult> {
    throw new AppError('AI_NOT_CONFIGURED', 'not configured');
  }
}

/** In-memory GitHub stand-in. Records every call so tests can assert on what was (not) requested. */
export class FakeGithub implements RepoProvider {
  readonly source = 'live' as const;
  calls: string[] = [];
  constructor(
    private files: Record<string, string>,
    private meta: Partial<RepoMeta> = {},
    private failWith?: AppError,
    private sha = 'abc123'
  ) {}
  setFiles(files: Record<string, string>, sha?: string) { this.files = files; if (sha) this.sha = sha; }
  async getRepo(owner: string, name: string): Promise<RepoMeta> {
    this.calls.push(`repo:${owner}/${name}`);
    if (this.failWith) throw this.failWith;
    return { owner, name, fullName: `${owner}/${name}`, url: `https://github.com/${owner}/${name}`, description: 'A fake repo', defaultBranch: 'main', language: 'JavaScript', stars: 7, visibility: 'public', ...this.meta };
  }
  async getTree() {
    this.calls.push('tree');
    const entries: TreeEntry[] = [];
    const dirs = new Set<string>();
    for (const [p, c] of Object.entries(this.files)) {
      const parts = p.split('/');
      for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
      entries.push({ path: p, type: 'file', size: c.length });
    }
    for (const d of dirs) entries.push({ path: d, type: 'dir' });
    return { commitSha: this.sha, entries, truncated: false };
  }
  async getFile(_o: string, _n: string, path: string): Promise<string | null> {
    this.calls.push(`file:${path}`);
    return this.files[path] ?? null;
  }
}

export interface Harness {
  app: Express;
  deps: AppDeps;
  ai: MockAI | UnconfiguredAI;
  github: FakeGithub;
}

export function makeHarness(opts: { ai?: MockAI | UnconfiguredAI; github?: FakeGithub; env?: Record<string, string> } = {}): Harness {
  clearSnapshotCache();
  const config = testConfig(opts.env);
  const base = createDefaultDeps(config);
  const ai = opts.ai ?? new UnconfiguredAI();
  const github = opts.github ?? new FakeGithub({ 'README.md': '# Demo\nA demo.\n', 'package.json': '{"name":"demo","scripts":{"test":"node --test"}}', 'src/index.js': 'export const x = 1;\n' });
  const deps: AppDeps = { ...base, ai, github, store: new WorkspaceStore(config.maxWorkspaces, config.workspaceTtlMs), analyzeGate: new Semaphore(3, 6) };
  return { app: createApp(deps), deps, ai, github };
}

export const SAMPLE_REPO: Record<string, string> = {
  'README.md': '# Notes app\nA small notes app.\n\n## Run\nnpm start\n',
  'package.json': JSON.stringify({ name: 'notes', scripts: { start: 'node src/index.js', test: 'node --test' }, dependencies: { express: '^4.0.0' } }, null, 2),
  'src/index.js': "import { createNote } from './notes.js';\nimport express from 'express';\nconst app = express();\ncreateNote('x');\n",
  'src/notes.js': "export function createNote(title) {\n  return { id: 1, title };\n}\n",
  'tests/notes.test.js': "import { createNote } from '../src/notes.js';\nimport test from 'node:test';\ntest('creates', () => createNote('a'));\n"
};

/** A valid, minimal AI-style patch for the fixture that differs from the shipped reference fix. */
export const AI_DIFF = '--- a/src/storage.js\n+++ b/src/storage.js\n@@ -6,7 +6,8 @@ export function createStorage(backend) {\n     save(tasks) {\n       const serialisable = tasks.map((task) => ({\n         id: task.id,\n-        title: task.title\n+        title: task.title,\n+        completed: Boolean(task.completed)\n       }));\n       backend.setItem(STORAGE_KEY, JSON.stringify(serialisable));\n     },\n';

export const json = (v: unknown) => JSON.stringify(v);

export const OVERVIEW_JSON = json({
  purpose: 'A tiny task manager.',
  problem: 'Keeps a list of tasks and persists them.',
  architecture: 'index wires storage, task list and renderer.',
  beginnerFocus: ['Start with src/index.js'],
  claims: [
    { text: 'The entry point wires everything together.', basis: 'confirmed', refs: [{ path: 'src/index.js', startLine: 1, endLine: 5 }] },
    { text: 'There is a Redis cache.', basis: 'confirmed', refs: [{ path: 'src/redis.js', startLine: 1, endLine: 3 }] }
  ]
});

export const DIAGNOSIS_JSON = json({
  reportedBehavior: { expected: 'Completed tasks persist', actual: 'They reset after reload', reproduction: 'Toggle a task, reload' },
  observedFacts: ['storage.save only writes id and title'],
  candidates: [
    {
      summary: 'save() omits the completed field',
      files: ['src/storage.js', 'src/ghost.js'],
      evidence: [
        { ref: { path: 'src/storage.js', startLine: 7, endLine: 11 }, whyItMatters: 'The mapped object has only id and title.' },
        { ref: { path: 'src/ghost.js', startLine: 1, endLine: 2 }, whyItMatters: 'Fabricated citation.' }
      ],
      confidence: 'high',
      verifyBy: 'Run tests/persistence.test.js',
      risks: 'Old saved data has no completed field.'
    },
    { summary: 'A guess with only a fabricated citation', files: [], evidence: [{ ref: { path: 'src/nowhere.js', startLine: 1 }, whyItMatters: 'x' }], confidence: 'high', verifyBy: 'n/a', risks: 'n/a' }
  ],
  missingEvidence: ['No browser logs'],
  nextInvestigation: 'Read src/storage.js'
});

export const PATCH_JSON = (diff = AI_DIFF) =>
  json({ summary: 'Persist completed', rootCauseHypothesis: 'save() drops completed', changes: [{ path: 'src/storage.js', description: 'add completed' }], diff, whyItMightWork: 'load reads it back', testsToRun: ['npm test'], regressions: ['none known'] });
