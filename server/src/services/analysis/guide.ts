import { basename } from '../../lib/paths.js';
import type { EvidenceBasis, Snapshot } from '../../types.js';
import type { FactRef, FactsOverview } from './overview.js';

export interface GuideStep {
  id: string;
  title: string;
  why: string;
  files: FactRef[];
  lookFor: string[];
  explanation: string;
  basis: EvidenceBasis;
  /** Completion is tracked client-side per workspace; the server always starts steps as not completed. */
  completed: false;
  nextStepId: string | null;
}

function fanIn(snapshot: Snapshot): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of snapshot.imports) if (e.status === 'resolved' && e.to && e.from !== e.to) m.set(e.to, (m.get(e.to) ?? 0) + 1);
  return m;
}

/** Build an ordered exploration path from repository evidence. Steps are only emitted when the evidence for them exists. */
export function buildGuide(snapshot: Snapshot, facts: FactsOverview): GuideStep[] {
  const steps: Omit<GuideStep, 'nextStepId' | 'completed'>[] = [];
  const langs = facts.stack.languages.map((l) => l.name);
  const isPython = langs[0] === 'Python';
  const isJs = langs[0] === 'JavaScript' || langs[0] === 'TypeScript';

  if (facts.readme) {
    steps.push({
      id: 'readme',
      title: 'Read the README',
      why: 'The README is the maintainers’ own description of what the project is for and how to run it.',
      files: [{ path: facts.readme.path, startLine: 1 }],
      lookFor: ['What problem the project solves', 'Setup and run instructions', 'Any “known issues” or contribution notes'],
      explanation: 'Start here to learn the project’s goal in the authors’ words. Treat run instructions as claims until you try them yourself — RepoPilot has not run them.',
      basis: 'confirmed'
    });
  }

  const manifestFiles = Object.keys(snapshot.files).filter((p) => ['package.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod'].includes(basename(p)));
  if (manifestFiles.length) {
    steps.push({
      id: 'manifest',
      title: isPython ? 'Check the Python project metadata' : 'Check the project manifest',
      why: 'Manifests list dependencies and the commands used to run, build and test the project.',
      files: manifestFiles.slice(0, 3).map((path) => ({ path, startLine: 1 })),
      lookFor: isPython ? ['Declared dependencies', 'Entry points or scripts', 'Test tooling'] : ['The "scripts" section (run/build/test)', 'Runtime dependencies versus dev dependencies', 'The "main" or "type" fields'],
      explanation: 'This tells you which tools the project relies on and how contributors are expected to work with it.',
      basis: 'confirmed'
    });
  }

  const entry = facts.entryPoints[0];
  if (entry) {
    steps.push({
      id: 'entry',
      title: 'Find the entry point',
      why: 'Execution starts here, so it shows how the pieces are wired together.',
      files: [entry.ref.path === entry.path ? { path: entry.path, startLine: 1 } : { path: entry.path, startLine: 1 }],
      lookFor: isPython ? ['Which modules are imported', 'How the app or CLI is created', 'Configuration loading'] : ['Which modules are imported', 'How the app or components are created and connected', 'Exported functions that others call'],
      explanation: `${entry.reason}. ${entry.basis === 'confirmed' ? 'This is confirmed by the project manifest.' : 'This is inferred from naming conventions, so double-check it.'}`,
      basis: entry.basis
    });

    const local = [...new Set(snapshot.imports.filter((e) => e.from === entry.path && e.status === 'resolved' && e.to).map((e) => e.to!))];
    if (local.length) {
      steps.push({
        id: 'follow-imports',
        title: 'Follow the imports from the entry point',
        why: 'The entry point’s local imports are the project’s main building blocks.',
        files: local.slice(0, 5).map((path) => ({ path, startLine: 1 })),
        lookFor: ['What each module is responsible for', 'Which module owns state or data', 'Where side effects (storage, network) happen'],
        explanation: `${basename(entry.path)} imports ${local.length} local module(s). Reading them in this order mirrors how the program is assembled.`,
        basis: 'inferred'
      });
    }
  }

  const fi = fanIn(snapshot);
  const hubs = [...fi.entries()]
    .filter(([p]) => snapshot.files[p]?.kind === 'source' && p !== entry?.path)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3);
  if (hubs.length) {
    steps.push({
      id: 'core-modules',
      title: 'Study the most depended-on modules',
      why: 'Files that many other files import are central; mistakes there ripple outward.',
      files: hubs.map(([path]) => ({ path, startLine: 1 })),
      lookFor: ['The public functions other files rely on', 'Assumptions about data shape', 'Error handling'],
      explanation: hubs.map(([p, n]) => `${p} is imported by ${n} file(s)`).join('; ') + '.',
      basis: 'inferred'
    });
  }

  const tests = Object.values(snapshot.files).filter((f) => f.kind === 'test');
  if (tests.length) {
    steps.push({
      id: 'tests',
      title: 'Read the tests',
      why: 'Tests describe the behaviour the authors expect, in executable form.',
      files: tests.slice(0, 4).map((f) => ({ path: f.path, startLine: 1 })),
      lookFor: ['Test names that describe behaviour', 'Which modules each test imports', isJs ? 'How to run them (see the "test" script)' : 'Fixtures and setup helpers'],
      explanation: `${tests.length} test file(s) were found. Reading a failing or relevant test is often the fastest way to learn what code is supposed to do.`,
      basis: 'confirmed'
    });
  }

  if (steps.length === 0) {
    steps.push({
      id: 'browse',
      title: 'Browse the file tree',
      why: 'Not enough structured evidence was found to build a tailored path.',
      files: Object.values(snapshot.files).slice(0, 4).map((f) => ({ path: f.path, startLine: 1 })),
      lookFor: ['Directory names that hint at responsibilities'],
      explanation: 'RepoPilot could not find a README, manifest or recognisable entry point, so this path is generic.',
      basis: 'unverified'
    });
  }

  return steps.map((s, i) => ({ ...s, completed: false as const, nextStepId: steps[i + 1]?.id ?? null }));
}
