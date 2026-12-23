import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { RepoMeta, TreeEntry } from '../../types.js';
import type { RepoProvider } from './provider.js';

export const FIXTURE_OWNER = 'repopilot-demo';
export const FIXTURE_NAME = 'task-manager';

/**
 * Serves the bundled demo fixture from disk. This is NOT a live GitHub repository and snapshots
 * built from it are always labelled source="fixture".
 */
export class FixtureProvider implements RepoProvider {
  readonly source = 'fixture' as const;
  constructor(private readonly dir: string) {}

  async getRepo(): Promise<RepoMeta> {
    return {
      owner: FIXTURE_OWNER,
      name: FIXTURE_NAME,
      fullName: `${FIXTURE_OWNER}/${FIXTURE_NAME}`,
      url: 'fixture://task-manager',
      description: 'Bundled demo fixture: a tiny task manager with one documented persistence bug.',
      defaultBranch: 'main',
      language: 'JavaScript',
      stars: null,
      visibility: 'unknown'
    };
  }

  async getTree() {
    const entries: TreeEntry[] = [];
    const walk = async (rel: string): Promise<void> => {
      const items = await readdir(join(this.dir, rel), { withFileTypes: true });
      for (const item of items.sort((a, b) => a.name.localeCompare(b.name))) {
        if (item.name === 'node_modules') continue;
        const path = rel ? `${rel}/${item.name}` : item.name;
        if (item.isDirectory()) {
          entries.push({ path, type: 'dir' });
          await walk(path);
        } else if (item.isFile()) {
          const s = await stat(join(this.dir, path));
          entries.push({ path, type: 'file', size: s.size });
        }
      }
    };
    await walk('');
    return { commitSha: 'fixture', entries, truncated: false };
  }

  async getFile(_owner: string, _name: string, path: string): Promise<string | null> {
    // Paths were validated by the analysis pipeline; still refuse anything that could leave the fixture dir.
    if (path.includes('..') || path.startsWith('/')) return null;
    try {
      return await readFile(join(this.dir, path), 'utf8');
    } catch {
      return null;
    }
  }
}
