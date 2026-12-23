import { buildSnapshot } from '../src/services/analysis/analyze.js';
import { FixtureProvider } from '../src/services/github/fixtureProvider.js';
import { testConfig, FakeGithub } from './helpers.js';
import type { Snapshot } from '../src/types.js';

export async function fixtureSnapshot(): Promise<Snapshot> {
  const config = testConfig();
  return (await buildSnapshot(new FixtureProvider(config.fixtureDir), 'repopilot-demo', 'task-manager', config)).snapshot;
}

let counter = 0;

/** Each call gets a unique commit sha: the snapshot cache is keyed by repo+commit, so reusing one would return stale content. */
export async function fakeSnapshot(files: Record<string, string>): Promise<Snapshot> {
  const config = testConfig();
  return (await buildSnapshot(new FakeGithub(files, {}, undefined, `sha-${++counter}`), 'o', 'r', config)).snapshot;
}
