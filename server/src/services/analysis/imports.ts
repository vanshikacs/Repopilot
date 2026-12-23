import { basename, dirname, extname, resolveRelative } from '../../lib/paths.js';
import type { ImportEdge, RepoFile } from '../../types.js';

const JS_EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.mts', '.cts']);
const PY_EXTS = new Set(['.py']);
const RESOLVE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.json'];

export function isImportSupported(path: string): boolean {
  const e = extname(path);
  return JS_EXTS.has(e) || PY_EXTS.has(e);
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/^\s*\/\/.*$/gm, '');
}

const JS_PATTERNS: RegExp[] = [
  /\bimport\s+(?:[\w*${}\s,]+?\s+from\s+)?['"]([^'"\n]+)['"]/g,
  /\bexport\s+(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s+from\s+['"]([^'"\n]+)['"]/g,
  /\brequire\(\s*['"]([^'"\n]+)['"]\s*\)/g,
  /\bimport\(\s*['"]([^'"\n]+)['"]\s*\)/g
];

export function extractJsSpecifiers(source: string): string[] {
  const text = stripComments(source);
  const found = new Set<string>();
  for (const re of JS_PATTERNS) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) if (m[1]) found.add(m[1]);
  }
  return [...found];
}

export function resolveJsSpecifier(from: string, spec: string, known: Set<string>): ImportEdge {
  const base = { from, specifier: spec };
  if (spec.startsWith('node:')) return { ...base, to: null, status: 'external' };
  if (!spec.startsWith('.')) {
    // Bare specifiers are npm packages; "@/" and "~/" style aliases need build config we do not read.
    if (spec.startsWith('@/') || spec.startsWith('~/') || spec.startsWith('#')) return { ...base, to: null, status: 'unresolved' };
    return { ...base, to: null, status: 'external' };
  }
  const target = resolveRelative(dirname(from), spec);
  if (target === null) return { ...base, to: null, status: 'unresolved' };

  const candidates = [target];
  // TypeScript ESM style: './x.js' may point at './x.ts'
  const withoutJs = target.replace(/\.(m|c)?js$/, '');
  if (withoutJs !== target) candidates.push(`${withoutJs}.ts`, `${withoutJs}.tsx`, `${withoutJs}.mts`);
  for (const ext of RESOLVE_EXTS) candidates.push(`${target}${ext}`);
  for (const ext of RESOLVE_EXTS) candidates.push(`${target}/index${ext}`);
  const hit = candidates.find((c) => known.has(c));
  return hit ? { ...base, to: hit, status: 'resolved' } : { ...base, to: null, status: 'unresolved' };
}

interface PySpec {
  specifier: string;
  level: number;
  module: string;
  names: string[];
}

export function extractPythonImports(source: string): PySpec[] {
  const out: PySpec[] = [];
  for (const rawLine of source.split('\n')) {
    const line = rawLine.replace(/#.*$/, '');
    const fromM = /^\s*from\s+(\.*)([\w.]*)\s+import\s+(.+?)\s*$/.exec(line);
    if (fromM) {
      const names = fromM[3]!.replace(/[()]/g, '').split(',').map((s) => s.trim().split(/\s+as\s+/)[0]!).filter(Boolean);
      out.push({ specifier: `${fromM[1]}${fromM[2]}`, level: fromM[1]!.length, module: fromM[2]!, names });
      continue;
    }
    const impM = /^\s*import\s+([\w.,\s]+?)\s*$/.exec(line);
    if (impM) {
      for (const part of impM[1]!.split(',')) {
        const mod = part.trim().split(/\s+as\s+/)[0]!;
        if (mod) out.push({ specifier: mod, level: 0, module: mod, names: [] });
      }
    }
  }
  return out;
}

export function resolvePythonImport(from: string, spec: PySpec, known: Set<string>): ImportEdge[] {
  const base = { from, specifier: spec.specifier };
  const tryModule = (modPath: string): string | null => {
    if (known.has(`${modPath}.py`)) return `${modPath}.py`;
    if (known.has(`${modPath}/__init__.py`)) return `${modPath}/__init__.py`;
    return null;
  };

  const roots = spec.level > 0 ? [] : ['', 'src'];
  let dir = dirname(from);
  if (spec.level > 0) {
    for (let i = 1; i < spec.level; i++) dir = dirname(dir);
    roots.push(dir);
  }
  const modParts = spec.module ? spec.module.split('.') : [];
  const edges: ImportEdge[] = [];

  for (const root of roots) {
    const prefix = [root, ...modParts].filter(Boolean).join('/');
    // "from pkg import name" may import a submodule file
    if (spec.names.length && (spec.level > 0 || modParts.length)) {
      for (const n of spec.names) {
        const sub = tryModule(`${prefix}/${n}`);
        if (sub) edges.push({ ...base, to: sub, status: 'resolved' });
      }
    } else if (spec.level > 0 && modParts.length === 0) {
      for (const n of spec.names) {
        const sub = tryModule(`${root}/${n}`.replace(/^\//, ''));
        if (sub) edges.push({ ...base, to: sub, status: 'resolved' });
      }
    }
    const direct = prefix ? tryModule(prefix) : null;
    if (direct) edges.push({ ...base, to: direct, status: 'resolved' });
    if (edges.length) return edges;
  }
  return [{ ...base, to: null, status: spec.level > 0 ? 'unresolved' : 'external' }];
}

export function extractImports(files: Record<string, RepoFile>, knownPaths: Set<string>): { edges: ImportEdge[]; unsupported: string[] } {
  const edges: ImportEdge[] = [];
  const unsupported: string[] = [];
  const seen = new Set<string>();
  const push = (e: ImportEdge) => {
    const key = `${e.from}\0${e.to ?? ''}\0${e.specifier}`;
    if (!seen.has(key)) {
      seen.add(key);
      edges.push(e);
    }
  };

  for (const file of Object.values(files)) {
    if (file.kind !== 'source' && file.kind !== 'test') continue;
    const ext = extname(file.path);
    if (JS_EXTS.has(ext)) {
      for (const spec of extractJsSpecifiers(file.content)) push(resolveJsSpecifier(file.path, spec, knownPaths));
    } else if (PY_EXTS.has(ext)) {
      for (const spec of extractPythonImports(file.content)) for (const e of resolvePythonImport(file.path, spec, knownPaths)) push(e);
    } else {
      unsupported.push(file.path);
    }
  }
  // basename import kept for tests that want deterministic ordering
  void basename;
  return { edges, unsupported };
}
