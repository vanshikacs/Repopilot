import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { safeNormalizeRepoPath } from '../../lib/paths.js';
import type { FileTree } from './trusted.js';

export interface TestFailure {
  name: string;
  message?: string;
  location?: { path: string; line: number };
}

export interface RunResult {
  label: 'baseline' | 'patched';
  command: string;
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  durationMs: number;
  tests: { total: number; pass: number; fail: number };
  failures: TestFailure[];
  outputExcerpt: string;
  outputTruncated: boolean;
}

export const RUN_TIMEOUT_MS = 30_000;
export const OUTPUT_CAP_BYTES = 64 * 1024;

/** Parse Node's TAP reporter output. Pure function: unit-tested without spawning anything. */
export function parseTap(output: string, workDir?: string): { tests: RunResult['tests']; failures: TestFailure[] } {
  const num = (key: string) => {
    const m = new RegExp(`^# ${key} (\\d+)\\s*$`, 'm').exec(output);
    return m ? Number(m[1]) : 0;
  };
  const tests = { total: num('tests'), pass: num('pass'), fail: num('fail') };
  const failures: TestFailure[] = [];
  const lines = output.split('\n');
  const toRepoPath = (raw: string): string | null => {
    let p = raw.replace(/^file:\/\//, '');
    // Normalise all backslashes to forward slashes so comparisons are cross-platform
    p = p.replace(/\\/g, '/');
    // On Windows file: URLs the drive letter had a leading slash: /C:/... → C:/...
    if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
    // Only produce a relative path if we can strip the workDir prefix.
    // When workDir is absent the path is absolute and we refuse to leak it.
    if (!workDir) return null;
    const wdNorm = workDir.replace(/\\/g, '/').replace(/\/$/, '');
    if (!p.startsWith(wdNorm)) return null;
    p = p.slice(wdNorm.length).replace(/^\//, '');
    return safeNormalizeRepoPath(p);
  };
  for (let i = 0; i < lines.length; i++) {
    const m = /^not ok \d+ - (.+?)\s*$/.exec(lines[i]!);
    if (!m) continue;
    const failure: TestFailure = { name: m[1]! };
    let end = i + 1;
    while (end < lines.length && end < i + 60 && !/^(not )?ok \d+ - /.test(lines[end]!) && !/^# /.test(lines[end]!)) end++;
    const block = lines.slice(i + 1, end);

    // error: either a one-line scalar or a YAML block scalar ("|-") whose first non-empty line is the message.
    const errIdx = block.findIndex((l) => /^\s+error:\s/.test(l));
    if (errIdx !== -1) {
      const line = block[errIdx]!;
      const value = line.replace(/^\s+error:\s*/, '').trim();
      if (/^[|>][-+]?$/.test(value)) {
        const indent = /^\s*/.exec(line)![0].length;
        const body: string[] = [];
        for (const l of block.slice(errIdx + 1)) {
          if (l.trim() !== '' && /^\s*/.exec(l)![0].length <= indent) break;
          if (l.trim() !== '') body.push(l.trim());
        }
        if (body.length) failure.message = body.slice(0, 2).join(' — ');
      } else if (value) failure.message = value.replace(/^'(.*)'$/, '$1');
    }

    // Prefer the assertion line from the stack (points at the failing statement) over the test's start line.
    const stackLine = block.find((l) => /\.test\.[a-z]+:\d+:\d+/.test(l) && !/node_modules|node:internal/.test(l) && !/^\s+location:/.test(l));
    // Path pattern covers Unix /path, Windows C:\path, and file:///C:/path URIs.
    const pathPat = String.raw`(?:file:///)?(?:[A-Za-z]:[\\/]|/)`;
    const loc =
      (stackLine ? new RegExp(String.raw`([^\s()'"]+?\.test\.[a-z]+):(\d+):\d+`).exec(stackLine) : null) ??
      new RegExp(String.raw`location:\s*'([^'"]+?\.test\.[a-z]+):(\d+):\d+'`).exec(block.join('\n'));
    if (loc) {
      const path = toRepoPath(loc[1]!);
      if (path) failure.location = { path, line: Number(loc[2]) };
    }
    failures.push(failure);
  }
  return { tests, failures };
}

/** Write a file tree into a fresh temp dir; refuses any path that would land outside it. */
async function materialise(tree: FileTree): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'repopilot-run-'));
  for (const [rel, content] of Object.entries(tree)) {
    const safe = safeNormalizeRepoPath(rel);
    if (!safe) throw new Error(`Refusing to write unsafe path: ${rel}`);
    const target = resolve(root, safe);
    if (!target.startsWith(root + sep)) throw new Error(`Refusing to write outside workspace: ${rel}`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
  }
  return root;
}

export interface TestRunner {
  /** Run the tree's tests. Callers MUST have established that the tree is trusted first-party code. */
  run(tree: FileTree, label: RunResult['label']): Promise<RunResult>;
}

/**
 * Runs `node --test` for a TRUSTED file tree inside a throwaway temp directory with a minimal environment
 * (no application secrets), Node permission flags scoping filesystem access to that directory, a wall-clock
 * timeout, and an output cap.
 *
 * SECURITY NOTE: this is NOT a sandbox. Node's permission model combined with --allow-child-process can be
 * bypassed by test code that spawns subprocesses, and network access is unrestricted. It is only safe because
 * callers execute byte-identical, first-party code (see classifyTrust). Never pass it untrusted code.
 */
export class TrustedNodeTestRunner implements TestRunner {
  constructor(private readonly timeoutMs = RUN_TIMEOUT_MS) {}

  async run(tree: FileTree, label: RunResult['label']): Promise<RunResult> {
    const root = await materialise(tree);
    const started = Date.now();
    const args = [
      '--max-old-space-size=256',
      '--permission',
      `--allow-fs-read=${root}`,
      `--allow-fs-write=${root}`,
      '--allow-child-process',
      '--test',
      '--test-reporter=tap'
    ];
    try {
      return await new Promise<RunResult>((resolvePromise) => {
        const child = spawn(process.execPath, args, {
          cwd: root,
          env: { PATH: process.env.PATH ?? '', HOME: root, NODE_ENV: 'test', CI: 'true' }, // deliberately excludes every other variable
          stdio: ['ignore', 'pipe', 'pipe'],
          detached: true
        });
        let out = '';
        let truncated = false;
        let timedOut = false;
        const collect = (chunk: Buffer) => {
          if (out.length >= OUTPUT_CAP_BYTES) {
            truncated = true;
            return;
          }
          out += chunk.toString('utf8');
          if (out.length > OUTPUT_CAP_BYTES) {
            out = out.slice(0, OUTPUT_CAP_BYTES);
            truncated = true;
          }
        };
        child.stdout.on('data', collect);
        child.stderr.on('data', collect);
        const killer = setTimeout(() => {
          timedOut = true;
          try {
            if (child.pid) process.kill(-child.pid, 'SIGKILL');
          } catch {
            child.kill('SIGKILL');
          }
        }, this.timeoutMs);
        child.on('close', (code, signal) => {
          clearTimeout(killer);
          const { tests, failures } = parseTap(out, root);
          resolvePromise({
            label,
            command: 'node --test --test-reporter=tap  (Node permission flags scope the filesystem to a temp directory)',
            exitCode: code,
            signal,
            timedOut,
            durationMs: Date.now() - started,
            tests,
            failures,
            outputExcerpt: out
              .replaceAll(root, '<workdir>')
              .replaceAll(root.replace(/\\/g, '/'), '<workdir>')
              .replaceAll(root.replace(/\\/g, '\\\\'), '<workdir>')
              .slice(0, 6000),
            outputTruncated: truncated || out.length > 6000
          });
        });
        child.on('error', () => {
          clearTimeout(killer);
          resolvePromise({ label, command: 'node --test', exitCode: null, signal: null, timedOut: false, durationMs: Date.now() - started, tests: { total: 0, pass: 0, fail: 0 }, failures: [], outputExcerpt: 'The test process could not be started.', outputTruncated: false });
        });
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
}
