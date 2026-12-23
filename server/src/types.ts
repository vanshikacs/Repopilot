import type { FileKind } from './lib/files.js';

export type { FileKind };
export type SnapshotSource = 'live' | 'fixture';

export interface RepoMeta {
  owner: string;
  name: string;
  fullName: string;
  url: string;
  description: string | null;
  defaultBranch: string;
  language: string | null;
  stars: number | null;
  visibility: 'public' | 'private' | 'unknown';
  empty?: boolean;
}

export interface TreeEntry {
  path: string;
  type: 'file' | 'dir';
  size?: number;
}

export interface RepoFile {
  path: string;
  size: number;
  language: string;
  kind: FileKind;
  content: string;
  lineCount: number;
}

export interface ImportEdge {
  from: string;
  specifier: string;
  to: string | null;
  /** resolved = target found inside the repository snapshot; external = package outside the repo; unresolved = could not be determined */
  status: 'resolved' | 'external' | 'unresolved';
}

export interface SnapshotLimits {
  treeTruncated: boolean;
  totalFilesInTree: number;
  filesFetched: number;
  filesSkipped: number;
  notes: string[];
}

export interface Snapshot {
  cacheKey: string;
  source: SnapshotSource;
  repo: RepoMeta;
  ref: string;
  commitSha: string | null;
  fetchedAt: string;
  analysisVersion: number;
  tree: TreeEntry[];
  files: Record<string, RepoFile>;
  imports: ImportEdge[];
  unsupportedImportFiles: string[];
  limits: SnapshotLimits;
}

export interface Reference {
  path: string;
  startLine?: number;
  endLine?: number;
  /** true only if the path (and line range, when given) exist in the indexed snapshot */
  verified: boolean;
}

export type EvidenceBasis = 'confirmed' | 'inferred' | 'unverified';

export interface Chunk {
  path: string;
  startLine: number;
  endLine: number;
  text: string;
}

export interface RetrievedChunk extends Chunk {
  score: number;
  reasons: string[];
}
