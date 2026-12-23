import { AppError } from '../../lib/errors.js';
import { safeNormalizeRepoPath } from '../../lib/paths.js';
import { extractSymbols, type Symbol } from '../retrieval/retrieve.js';
import type { RepoFile, Snapshot } from '../../types.js';

export interface FileFacts {
  path: string;
  language: string;
  kind: RepoFile['kind'];
  lineCount: number;
  size: number;
  symbols: Symbol[];
  imports: Array<{ specifier: string; to: string | null; status: 'resolved' | 'external' | 'unresolved' }>;
  importedBy: string[];
  relatedTests: string[];
  /** Whether import extraction is supported for this file's language. */
  importsSupported: boolean;
}

export function getFile(snapshot: Snapshot, rawPath: unknown): RepoFile {
  const path = safeNormalizeRepoPath(rawPath);
  if (!path) throw new AppError('INVALID_REQUEST', 'Invalid file path.');
  const file = snapshot.files[path];
  if (!file) {
    const inTree = snapshot.tree.some((t) => t.type === 'file' && t.path === path);
    throw new AppError('FILE_NOT_FOUND', inTree ? 'This file exists in the repository but was not retrieved for analysis.' : 'File not found in this repository snapshot.', {
      hint: inTree ? 'It may be too large, binary, vendored or beyond the file limit.' : 'Pick a file from the explorer.'
    });
  }
  return file;
}

export function buildFileFacts(snapshot: Snapshot, file: RepoFile): FileFacts {
  const imports = snapshot.imports.filter((e) => e.from === file.path).map((e) => ({ specifier: e.specifier, to: e.to, status: e.status }));
  const importedBy = [...new Set(snapshot.imports.filter((e) => e.to === file.path).map((e) => e.from))];
  const relatedTests = importedBy.filter((p) => snapshot.files[p]?.kind === 'test');
  return {
    path: file.path,
    language: file.language,
    kind: file.kind,
    lineCount: file.lineCount,
    size: file.size,
    symbols: extractSymbols(file),
    imports,
    importedBy,
    relatedTests,
    importsSupported: !snapshot.unsupportedImportFiles.includes(file.path)
  };
}
