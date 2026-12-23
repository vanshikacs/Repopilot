import { AppError } from './errors.js';

const MAX_PATH_LENGTH = 300;

/**
 * Normalise a repository-relative path to forward-slash POSIX form.
 * Rejects absolute paths, drive letters, NUL bytes, backslash tricks and any ".." traversal.
 * Throws AppError(INVALID_REQUEST) on unsafe input.
 */
export function normalizeRepoPath(input: unknown): string {
  if (typeof input !== 'string') throw new AppError('INVALID_REQUEST', 'Path must be a string.');
  if (input.length === 0) throw new AppError('INVALID_REQUEST', 'Path must not be empty.');
  if (input.length > MAX_PATH_LENGTH) throw new AppError('INVALID_REQUEST', 'Path is too long.');
  if (input.includes('\0')) throw new AppError('INVALID_REQUEST', 'Path contains an invalid character.');
  if (input.includes('\\')) throw new AppError('INVALID_REQUEST', 'Path must use forward slashes.');
  if (input.startsWith('/')) throw new AppError('INVALID_REQUEST', 'Path must be relative to the repository root.');
  if (/^[A-Za-z]:/.test(input)) throw new AppError('INVALID_REQUEST', 'Path must be relative to the repository root.');

  const out: string[] = [];
  for (const part of input.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') throw new AppError('INVALID_REQUEST', 'Path traversal is not allowed.');
    out.push(part);
  }
  if (out.length === 0) throw new AppError('INVALID_REQUEST', 'Path must not be empty.');
  return out.join('/');
}

/** Same as normalizeRepoPath but returns null instead of throwing. */
export function safeNormalizeRepoPath(input: unknown): string | null {
  try {
    return normalizeRepoPath(input);
  } catch {
    return null;
  }
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i);
}

export function basename(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? path : path.slice(i + 1);
}

export function extname(path: string): string {
  const b = basename(path);
  const i = b.lastIndexOf('.');
  return i <= 0 ? '' : b.slice(i).toLowerCase();
}

/** Join a base directory and a relative specifier, resolving "." and ".." without leaving the repo root. */
export function resolveRelative(baseDir: string, specifier: string): string | null {
  const parts = baseDir ? baseDir.split('/') : [];
  for (const seg of specifier.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (parts.length === 0) return null; // would escape repository root
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join('/');
}
