import { basename, dirname } from '../../lib/paths.js';
import { isEntryPointName, isReadme } from '../../lib/files.js';
import type { EvidenceBasis, RepoFile, Snapshot } from '../../types.js';

export interface FactRef {
  path: string;
  startLine?: number;
  endLine?: number;
}

export interface FactsOverview {
  stack: { languages: Array<{ name: string; files: number }>; frameworks: Array<{ name: string; basis: EvidenceBasis; ref: FactRef }>; packageManagers: string[] };
  entryPoints: Array<{ path: string; basis: EvidenceBasis; reason: string; ref: FactRef }>;
  keyDependencies: Array<{ name: string; version?: string; section: string; ref: FactRef }>;
  commands: Array<{ name: string; command: string; source: FactRef; note: string }>;
  directories: Array<{ path: string; files: number }>;
  readme: { path: string; excerpt: string; truncated: boolean } | null;
  stats: { filesInTree: number; filesAnalyzed: number; importEdgesResolved: number; importEdgesUnresolved: number };
  limitations: string[];
}

const FRAMEWORKS: Array<[RegExp, string]> = [
  [/^react$/, 'React'], [/^vue$/, 'Vue'], [/^svelte$/, 'Svelte'], [/^next$/, 'Next.js'], [/^express$/, 'Express'],
  [/^fastify$/, 'Fastify'], [/^koa$/, 'Koa'], [/^@nestjs\/core$/, 'NestJS'], [/^vite$/, 'Vite'], [/^vitest$/, 'Vitest'],
  [/^jest$/, 'Jest'], [/^tailwindcss$/, 'Tailwind CSS'], [/^typescript$/, 'TypeScript'], [/^django$/i, 'Django'],
  [/^flask$/i, 'Flask'], [/^fastapi$/i, 'FastAPI'], [/^pytest$/i, 'pytest'], [/^numpy$/i, 'NumPy'], [/^pandas$/i, 'pandas']
];

function lineOf(content: string, needle: string): number | undefined {
  const idx = content.split('\n').findIndex((l) => l.includes(needle));
  return idx === -1 ? undefined : idx + 1;
}

function parsePackageJson(file: RepoFile): Record<string, unknown> | null {
  try {
    const v = JSON.parse(file.content);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function asRecord(v: unknown): Record<string, string> {
  return v && typeof v === 'object' ? (v as Record<string, string>) : {};
}

export function buildFactsOverview(snapshot: Snapshot): FactsOverview {
  const files = Object.values(snapshot.files);
  const filePaths = new Set(snapshot.tree.filter((e) => e.type === 'file').map((e) => e.path));

  const langCount = new Map<string, number>();
  for (const f of files) if (f.kind === 'source' || f.kind === 'test') langCount.set(f.language, (langCount.get(f.language) ?? 0) + 1);
  const languages = [...langCount.entries()].map(([name, n]) => ({ name, files: n })).sort((a, b) => b.files - a.files);

  const frameworks: FactsOverview['stack']['frameworks'] = [];
  const keyDependencies: FactsOverview['keyDependencies'] = [];
  const commands: FactsOverview['commands'] = [];
  const entryPoints: FactsOverview['entryPoints'] = [];
  const packageManagers = new Set<string>();

  for (const f of files) {
    const b = basename(f.path);
    if (b === 'package.json') {
      packageManagers.add('npm (package.json)');
      const pkg = parsePackageJson(f);
      if (!pkg) continue;
      const depSections: Array<[string, Record<string, string>]> = [['dependencies', asRecord(pkg.dependencies)], ['devDependencies', asRecord(pkg.devDependencies)]];
      for (const [section, deps] of depSections) {
        for (const [name, version] of Object.entries(deps)) {
          const ref = { path: f.path, startLine: lineOf(f.content, `"${name}"`) };
          if (section === 'dependencies' && keyDependencies.length < 15) keyDependencies.push({ name, version, section, ref });
          const fw = FRAMEWORKS.find(([re]) => re.test(name));
          if (fw && !frameworks.some((x) => x.name === fw[1])) frameworks.push({ name: fw[1], basis: 'confirmed', ref });
        }
      }
      for (const [name, command] of Object.entries(asRecord(pkg.scripts))) {
        commands.push({
          name,
          command: String(command),
          source: { path: f.path, startLine: lineOf(f.content, `"${name}"`) },
          note: 'Documented in package.json. RepoPilot has not run this command.'
        });
      }
      for (const key of ['main', 'module'] as const) {
        const target = pkg[key];
        if (typeof target === 'string') {
          const norm = target.replace(/^\.\//, '');
          const dir = dirname(f.path);
          const full = dir ? `${dir}/${norm}` : norm;
          if (filePaths.has(full)) entryPoints.push({ path: full, basis: 'confirmed', reason: `Declared as "${key}" in ${f.path}`, ref: { path: f.path, startLine: lineOf(f.content, `"${key}"`) } });
        }
      }
    } else if (b === 'requirements.txt') {
      packageManagers.add('pip (requirements.txt)');
      f.content.split('\n').forEach((line, i) => {
        const m = /^([A-Za-z0-9_.-]+)\s*(?:[=<>!~]=?\s*([\w.*]+))?/.exec(line.trim());
        if (!m || line.trim().startsWith('#') || !line.trim()) return;
        const name = m[1]!;
        const ref = { path: f.path, startLine: i + 1 };
        if (keyDependencies.length < 15) keyDependencies.push({ name, version: m[2], section: 'requirements', ref });
        const fw = FRAMEWORKS.find(([re]) => re.test(name));
        if (fw && !frameworks.some((x) => x.name === fw[1])) frameworks.push({ name: fw[1], basis: 'confirmed', ref });
      });
    } else if (b === 'pyproject.toml') {
      packageManagers.add('Python (pyproject.toml)');
      for (const [re, name] of FRAMEWORKS) {
        const m = f.content.match(new RegExp(`["']?(${re.source.replace(/\^|\$/g, '')})["']?\\s*[=<>~\\[",]`, 'i'));
        if (m && !frameworks.some((x) => x.name === name)) frameworks.push({ name, basis: 'inferred', ref: { path: f.path, startLine: lineOf(f.content, m[1]!) } });
      }
    } else if (b === 'Cargo.toml') packageManagers.add('Cargo (Cargo.toml)');
    else if (b === 'go.mod') packageManagers.add('Go modules (go.mod)');
  }

  // Heuristic entry points (clearly labelled inferred)
  for (const f of files) {
    if (f.kind !== 'source') continue;
    if (isEntryPointName(f.path) || (f.path.endsWith('.go') && /^package main\b/m.test(f.content))) {
      if (!entryPoints.some((e) => e.path === f.path)) {
        entryPoints.push({ path: f.path, basis: 'inferred', reason: 'File name or contents match a common entry-point convention', ref: { path: f.path, startLine: 1 } });
      }
    }
  }
  entryPoints.sort((a, b) => (a.basis === b.basis ? a.path.split('/').length - b.path.split('/').length : a.basis === 'confirmed' ? -1 : 1));

  const dirCounts = new Map<string, number>();
  for (const e of snapshot.tree) {
    if (e.type !== 'file') continue;
    const top = e.path.includes('/') ? e.path.split('/')[0]! : '.';
    dirCounts.set(top, (dirCounts.get(top) ?? 0) + 1);
  }
  const directories = [...dirCounts.entries()].filter(([d]) => d !== '.').map(([path, n]) => ({ path, files: n })).sort((a, b) => b.files - a.files);

  const readmeFile = files.find((f) => isReadme(f.path) && !f.path.includes('/'));
  const readme = readmeFile ? { path: readmeFile.path, excerpt: readmeFile.content.slice(0, 1500), truncated: readmeFile.content.length > 1500 } : null;

  const limitations = [
    'Import relationships come from static pattern matching, not from running or compiling the code.',
    ...snapshot.limits.notes
  ];
  if (snapshot.limits.filesFetched === 0) limitations.push('None of the repository’s files could be analysed (they are binary, vendored, too large or an unsupported type), so the overview, map and Q&A have nothing to work from.');
  else if (!files.some((f) => f.kind === 'source')) limitations.push('No supported source files were found, so there is no code to map, retrieve from or diagnose.');
  if (!readme) limitations.push('No top-level README was found, so project purpose is inferred only from code and manifests.');
  if (entryPoints.length === 0) limitations.push('No entry point could be identified with the supported conventions.');

  return {
    stack: { languages, frameworks, packageManagers: [...packageManagers] },
    entryPoints,
    keyDependencies,
    commands,
    directories,
    readme,
    stats: {
      filesInTree: snapshot.limits.totalFilesInTree,
      filesAnalyzed: snapshot.limits.filesFetched,
      importEdgesResolved: snapshot.imports.filter((e) => e.status === 'resolved').length,
      importEdgesUnresolved: snapshot.imports.filter((e) => e.status === 'unresolved').length
    },
    limitations
  };
}
