import { describe, expect, it } from 'vitest';
import { classifyFile, fetchPriority, isBinaryPath, isIgnoredPath, isTestPath } from '../src/lib/files.js';

describe('file filtering', () => {
  it('ignores vendored, generated and lock files', () => {
    for (const p of ['node_modules/x/index.js', 'a/vendor/b.go', 'dist/app.js', 'package-lock.json', 'web/app.min.js', '.git/config', 'pkg/__pycache__/x.pyc']) expect(isIgnoredPath(p)).toBe(true);
    expect(isIgnoredPath('src/distance.js')).toBe(false);
    expect(isIgnoredPath('src/build.js')).toBe(false);
  });
  it('detects binary files', () => {
    for (const p of ['logo.png', 'a.PDF', 'font.woff2', 'lib.so']) expect(isBinaryPath(p)).toBe(true);
    expect(isBinaryPath('index.js')).toBe(false);
  });
  it('classifies files', () => {
    expect(classifyFile('README.md')).toBe('doc');
    expect(classifyFile('tests/a.test.js')).toBe('test');
    expect(classifyFile('pkg/test_x.py')).toBe('test');
    expect(classifyFile('package.json')).toBe('config');
    expect(classifyFile('src/a.ts')).toBe('source');
    expect(isTestPath('src/a.spec.ts')).toBe(true);
  });
  it('never fetches ignored, binary or oversized files and prefers README/manifests/entry points', () => {
    expect(fetchPriority('node_modules/a.js', 10, 1000)).toBeNull();
    expect(fetchPriority('a.png', 10, 1000)).toBeNull();
    expect(fetchPriority('big.js', 5000, 1000)).toBeNull();
    const readme = fetchPriority('README.md', 10, 1000)!;
    const deep = fetchPriority('a/b/c/d/util.js', 10, 1000)!;
    const entry = fetchPriority('src/index.js', 10, 1000)!;
    expect(readme).toBeGreaterThan(entry);
    expect(entry).toBeGreaterThan(deep);
  });
});
