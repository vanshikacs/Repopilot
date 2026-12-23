import { Octokit } from '@octokit/rest';
import { AppError } from '../../lib/errors.js';
import type { RepoMeta, TreeEntry } from '../../types.js';
import type { RepoProvider } from './provider.js';

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;

interface HttpLikeError {
  status?: number;
  message?: string;
  response?: { headers?: Record<string, string | undefined> };
  name?: string;
  code?: string;
}

/** Translate Octokit/network failures into stable, user-actionable AppErrors. */
export function mapGithubError(err: unknown, hasToken: boolean): AppError {
  if (err instanceof AppError) return err;
  const e = err as HttpLikeError;
  const status = e?.status;
  const headers = e?.response?.headers ?? {};
  const message = String(e?.message ?? '');

  if ((status === 403 || status === 429) && (headers['x-ratelimit-remaining'] === '0' || /rate limit/i.test(message))) {
    const reset = headers['x-ratelimit-reset'];
    const resetAt = reset ? new Date(Number(reset) * 1000).toISOString() : undefined;
    return new AppError('GITHUB_RATE_LIMITED', 'The GitHub API rate limit has been reached.', {
      hint: hasToken
        ? `Wait for the limit to reset${resetAt ? ` (${resetAt})` : ''} and try again.`
        : 'Set GITHUB_TOKEN on the server to raise the limit, or wait and try again.',
      details: resetAt ? { resetAt } : undefined
    });
  }
  if (status === 404) {
    return new AppError('REPOSITORY_NOT_FOUND', 'Repository not found, or it is private.', {
      hint: 'Check the owner and repository name. Private repositories need an authorised GITHUB_TOKEN.'
    });
  }
  if (status === 409 && /empty/i.test(message)) {
    return new AppError('REPOSITORY_EMPTY', 'This repository is empty.', { hint: 'Push some files first, or try a different repository.' });
  }
  if (status === 401) {
    return new AppError('GITHUB_ACCESS_DENIED', 'GitHub rejected the configured credentials.', { hint: 'Check or rotate GITHUB_TOKEN on the server.' });
  }
  if (status === 403) {
    return new AppError('GITHUB_ACCESS_DENIED', 'GitHub denied access to this repository.', {
      hint: 'The repository may be restricted or the network may block GitHub API access for this server.'
    });
  }
  return new AppError('GITHUB_UNAVAILABLE', 'Could not reach the GitHub API.', { hint: 'Check network connectivity and try again in a moment.' });
}

function isTransient(err: unknown): boolean {
  const e = err as HttpLikeError;
  if (e?.status && e.status >= 500) return true;
  if (e?.status) return false;
  return true; // no HTTP status: network failure or timeout
}

async function withRetry<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
    } catch (err) {
      if (attempt >= MAX_RETRIES || !isTransient(err)) throw err;
      await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
      attempt += 1;
    }
  }
}

export class GithubProvider implements RepoProvider {
  readonly source = 'live' as const;
  private readonly octokit: Octokit;
  private readonly hasToken: boolean;

  constructor(token?: string, octokit?: Octokit) {
    this.hasToken = Boolean(token);
    this.octokit = octokit ?? new Octokit({ auth: token, userAgent: 'RepoPilot/0.1' });
  }

  async getRepo(owner: string, name: string): Promise<RepoMeta> {
    try {
      const { data } = await withRetry((signal) => this.octokit.repos.get({ owner, repo: name, request: { signal } }));
      return {
        owner: data.owner.login,
        name: data.name,
        fullName: data.full_name,
        url: data.html_url,
        description: data.description,
        defaultBranch: data.default_branch,
        language: data.language,
        stars: data.stargazers_count,
        visibility: data.private ? 'private' : 'public',
        empty: data.size === 0
      };
    } catch (err) {
      throw mapGithubError(err, this.hasToken);
    }
  }

  async getTree(owner: string, name: string, branch: string) {
    try {
      const b = await withRetry((signal) => this.octokit.repos.getBranch({ owner, repo: name, branch, request: { signal } }));
      const treeSha = b.data.commit.commit.tree.sha;
      const { data } = await withRetry((signal) =>
        this.octokit.git.getTree({ owner, repo: name, tree_sha: treeSha, recursive: 'true', request: { signal } })
      );
      const entries: TreeEntry[] = [];
      for (const item of data.tree) {
        if (!item.path) continue;
        if (item.type === 'blob') entries.push({ path: item.path, type: 'file', size: item.size ?? 0 });
        else if (item.type === 'tree') entries.push({ path: item.path, type: 'dir' });
      }
      return { commitSha: b.data.commit.sha, entries, truncated: Boolean(data.truncated) };
    } catch (err) {
      throw mapGithubError(err, this.hasToken);
    }
  }

  async getFile(owner: string, name: string, path: string, ref: string): Promise<string | null> {
    try {
      const res = await withRetry((signal) =>
        this.octokit.request('GET /repos/{owner}/{repo}/contents/{path}', {
          owner,
          repo: name,
          path,
          ref,
          headers: { accept: 'application/vnd.github.raw+json' },
          request: { signal }
        })
      );
      return typeof res.data === 'string' ? res.data : null;
    } catch (err) {
      if ((err as HttpLikeError)?.status === 404) return null;
      throw mapGithubError(err, this.hasToken);
    }
  }
}
