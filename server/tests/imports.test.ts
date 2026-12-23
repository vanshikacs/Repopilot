import { describe, expect, it } from 'vitest';
import { extractImports, extractJsSpecifiers, extractPythonImports, resolveJsSpecifier } from '../src/services/analysis/imports.js';
import type { RepoFile } from '../src/types.js';

const file = (path: string, content: string): RepoFile => ({ path, size: content.length, language: 'x', kind: 'source', content, lineCount: content.split('\n').length });

describe('JavaScript imports', () => {
  it('extracts import/require/export-from/dynamic import forms', () => {
    const src = `import a from './a.js';\nimport {b} from "../b";\nexport * from './c';\nconst d = require('./d');\nconst e = await import('./e.js');\nimport 'side-effect';\n// import x from './commented'\n`;
    expect(extractJsSpecifiers(src).sort()).toEqual(['../b', './a.js', './c', './d', './e.js', 'side-effect'].sort());
  });
  it('resolves relative specifiers with extension and index fallbacks', () => {
    const known = new Set(['src/a.js', 'src/lib/index.js', 'src/b.ts']);
    expect(resolveJsSpecifier('src/x.js', './a.js', known)).toMatchObject({ status: 'resolved', to: 'src/a.js' });
    expect(resolveJsSpecifier('src/x.js', './a', known)).toMatchObject({ status: 'resolved', to: 'src/a.js' });
    expect(resolveJsSpecifier('src/x.js', './lib', known)).toMatchObject({ status: 'resolved', to: 'src/lib/index.js' });
    // TypeScript ESM convention: './b.js' written in source points at b.ts on disk.
    expect(resolveJsSpecifier('src/x.ts', './b.js', known)).toMatchObject({ status: 'resolved', to: 'src/b.ts' });
  });
  it('marks packages external and missing files unresolved, never inventing a target', () => {
    const known = new Set(['src/a.js']);
    expect(resolveJsSpecifier('src/x.js', 'express', known)).toMatchObject({ status: 'external', to: null });
    expect(resolveJsSpecifier('src/x.js', 'node:fs', known)).toMatchObject({ status: 'external', to: null });
    expect(resolveJsSpecifier('src/x.js', './missing', known)).toMatchObject({ status: 'unresolved', to: null });
    expect(resolveJsSpecifier('src/x.js', '../../escape', known)).toMatchObject({ status: 'unresolved', to: null });
  });
});

describe('Python imports', () => {
  it('extracts import and from-import statements', () => {
    const specs = extractPythonImports('import os\nimport a.b as c\nfrom .x import y\nfrom pkg.mod import z\n# import nope\n');
    expect(specs).toEqual([
      { specifier: 'os', level: 0, module: 'os', names: [] },
      { specifier: 'a.b', level: 0, module: 'a.b', names: [] },
      { specifier: '.x', level: 1, module: 'x', names: ['y'] },
      { specifier: 'pkg.mod', level: 0, module: 'pkg.mod', names: ['z'] }
    ]);
  });
});

describe('extractImports', () => {
  it('builds edges for supported files and lists unsupported source files', () => {
    const files = {
      'a.js': file('a.js', "import './b.js';\nimport x from 'react';"),
      'b.js': file('b.js', ''),
      'main.go': file('main.go', 'package main'),
      'p/m.py': file('p/m.py', 'from . import n\n'),
      'p/n.py': file('p/n.py', '')
    };
    const { edges, unsupported } = extractImports(files, new Set(Object.keys(files)));
    expect(edges.find((e) => e.from === 'a.js' && e.to === 'b.js')?.status).toBe('resolved');
    expect(edges.find((e) => e.specifier === 'react')?.status).toBe('external');
    expect(unsupported).toContain('main.go');
    expect(edges.every((e) => e.status !== 'resolved' || (e.to !== null && e.to in files))).toBe(true);
  });
});
