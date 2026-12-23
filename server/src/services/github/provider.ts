import type { RepoMeta, SnapshotSource, TreeEntry } from '../../types.js';

/** Everything the analysis pipeline needs from a repository host. Implementations must never execute repository code. */
export interface RepoProvider {
  readonly source: SnapshotSource;
  getRepo(owner: string, name: string): Promise<RepoMeta>;
  getTree(owner: string, name: string, branch: string): Promise<{ commitSha: string | null; entries: TreeEntry[]; truncated: boolean }>;
  /** Returns the file text, or null when the file is missing. */
  getFile(owner: string, name: string, path: string, ref: string): Promise<string | null>;
}
