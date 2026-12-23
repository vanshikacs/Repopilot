import { AppError } from './errors.js';

export interface ParsedRepoUrl {
  owner: string;
  name: string;
  /** Canonical URL rebuilt from validated parts. The raw user string is never used for fetching. */
  url: string;
}

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
const ALLOWED_HOSTS = new Set(['github.com', 'www.github.com']);

function bad(message: string, hint?: string): never {
  throw new AppError('INVALID_REPOSITORY_URL', message, { hint: hint ?? 'Use the form https://github.com/OWNER/REPOSITORY' });
}

/**
 * Strictly parse a canonical GitHub repository URL.
 * Only https://github.com/OWNER/REPO (optionally with .git or a trailing slash) is accepted.
 */
export function parseGithubRepoUrl(input: unknown): ParsedRepoUrl {
  if (typeof input !== 'string') bad('Repository URL must be a string.');
  const raw = input.trim();
  if (!raw) bad('Enter a GitHub repository URL.');
  if (raw.length > 200) bad('Repository URL is too long.');
  if (/[\s\u0000-\u001f]/.test(raw)) bad('Repository URL must not contain whitespace or control characters.');

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return bad('That is not a valid URL.', 'Include the scheme, for example https://github.com/OWNER/REPOSITORY');
  }

  if (url.protocol !== 'https:') bad(`Unsupported URL scheme "${url.protocol.replace(':', '')}". Only https is accepted.`);
  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase())) bad(`Unsupported host "${url.hostname}". Only github.com repositories are supported.`);
  if (url.username || url.password) bad('Repository URL must not contain credentials.');
  if (url.port) bad('Repository URL must not specify a port.');
  if (url.search || url.hash) bad('Repository URL must not contain a query string or fragment.');

  const segments = url.pathname.split('/').filter((s, i, arr) => !(s === '' && (i === 0 || i === arr.length - 1)));
  if (segments.length < 2) bad('The URL must include both an owner and a repository name.');
  if (segments.length > 2) bad('Only repository root URLs are supported (no /tree/, /blob/ or deeper paths).');

  const owner = segments[0]!;
  let name = segments[1]!;
  if (name.toLowerCase().endsWith('.git')) name = name.slice(0, -4);

  if (!OWNER_RE.test(owner)) bad(`"${owner}" is not a valid GitHub owner name.`);
  if (!REPO_RE.test(name) || name === '.' || name === '..') bad(`"${name}" is not a valid GitHub repository name.`);

  return { owner, name, url: `https://github.com/${owner}/${name}` };
}
