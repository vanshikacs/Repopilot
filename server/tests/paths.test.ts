import { describe, expect, it } from 'vitest';
import { dirname, extname, normalizeRepoPath, resolveRelative, safeNormalizeRepoPath } from '../src/lib/paths.js';

describe('normalizeRepoPath', () => {
  it('normalises harmless variants', () => {
    expect(normalizeRepoPath('src//a/./b.js')).toBe('src/a/b.js');
    expect(normalizeRepoPath('./README.md')).toBe('README.md');
  });
  it.each(['../etc/passwd', 'a/../../b', '/etc/passwd', 'C:\\Windows', 'C:/Windows', 'a\\b', 'a\0b', '', '.', './', 'x'.repeat(400)])('rejects %j', (p) => {
    expect(() => normalizeRepoPath(p)).toThrow();
    expect(safeNormalizeRepoPath(p)).toBeNull();
  });
  it('rejects non-strings', () => {
    expect(safeNormalizeRepoPath(null)).toBeNull();
    expect(safeNormalizeRepoPath({})).toBeNull();
  });
});

describe('resolveRelative / dirname / extname', () => {
  it('resolves within the repo', () => {
    expect(resolveRelative('src/lib', '../a.js')).toBe('src/a.js');
    expect(resolveRelative('src', './b')).toBe('src/b');
  });
  it('refuses to escape the root', () => {
    expect(resolveRelative('src', '../../x')).toBeNull();
  });
  it('helpers', () => {
    expect(dirname('a/b/c.js')).toBe('a/b');
    expect(dirname('c.js')).toBe('');
    expect(extname('a/B.TSX')).toBe('.tsx');
    expect(extname('.gitignore')).toBe('');
  });
});
