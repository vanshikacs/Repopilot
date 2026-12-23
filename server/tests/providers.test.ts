import { describe, expect, it, vi } from 'vitest';
import type { Octokit } from '@octokit/rest';
import { ConfigError, loadConfig } from '../src/config.js';
import { AppError, redact } from '../src/lib/errors.js';
import { GithubProvider, mapGithubError } from '../src/services/github/githubProvider.js';
import { GroqProvider } from '../src/services/ai/groq.js';
import { notConfiguredReason, toAiStatus } from '../src/services/ai/status.js';
import { testConfig } from './helpers.js';

/* NOTE: these tests exercise the adapters against injected fakes. They do NOT contact GitHub or Groq. */

const httpError = (status: number, message = 'x', headers: Record<string, string> = {}) => Object.assign(new Error(message), { status, response: { headers } });

describe('mapGithubError', () => {
  it('maps rate limits (with and without a token) and includes the reset time', () => {
    const reset = String(Math.floor(Date.now() / 1000) + 600);
    const withoutToken = mapGithubError(httpError(403, 'API rate limit exceeded', { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset }), false);
    expect(withoutToken).toMatchObject({ code: 'GITHUB_RATE_LIMITED', status: 429 });
    expect(withoutToken.hint).toMatch(/GITHUB_TOKEN/);
    expect((withoutToken.details as { resetAt: string }).resetAt).toMatch(/^\d{4}-/);
    expect(mapGithubError(httpError(429), true).hint).not.toMatch(/Set GITHUB_TOKEN/);
  });
  it.each([
    [404, 'REPOSITORY_NOT_FOUND', 404],
    [401, 'GITHUB_ACCESS_DENIED', 403],
    [403, 'GITHUB_ACCESS_DENIED', 403],
    [500, 'GITHUB_UNAVAILABLE', 502],
    [undefined, 'GITHUB_UNAVAILABLE', 502]
  ] as const)('status %s → %s', (status, code, http) => {
    const e = mapGithubError(status ? httpError(status) : new Error('ECONNRESET'), false);
    expect(e).toMatchObject({ code, status: http });
  });
  it('maps empty repository (409) and passes AppErrors through untouched', () => {
    expect(mapGithubError(httpError(409, 'Git Repository is empty.'), false).code).toBe('REPOSITORY_EMPTY');
    const own = new AppError('INVALID_REQUEST', 'x');
    expect(mapGithubError(own, false)).toBe(own);
  });
  it('never exposes raw provider messages', () => {
    expect(mapGithubError(httpError(500, 'internal secret detail ghp_ABCDEFGHIJKLMNOPQRSTUVWX'), false).message).not.toMatch(/secret|ghp_/);
  });
});

function fakeOctokit(handlers: { get?: () => unknown; getBranch?: () => unknown; getTree?: () => unknown; request?: () => unknown }): Octokit {
  return {
    repos: { get: vi.fn(handlers.get ?? (() => Promise.reject(httpError(404)))), getBranch: vi.fn(handlers.getBranch ?? (() => Promise.reject(httpError(404)))) },
    git: { getTree: vi.fn(handlers.getTree ?? (() => Promise.reject(httpError(404)))) },
    request: vi.fn(handlers.request ?? (() => Promise.reject(httpError(404))))
  } as unknown as Octokit;
}

describe('GithubProvider (fake Octokit)', () => {
  it('maps repo metadata, tree and file content', async () => {
    const oct = fakeOctokit({
      get: async () => ({ data: { owner: { login: 'Acme' }, name: 'Widgets', full_name: 'Acme/Widgets', html_url: 'https://github.com/Acme/Widgets', description: 'd', default_branch: 'trunk', language: 'Go', stargazers_count: 12, private: false, size: 5 } }),
      getBranch: async () => ({ data: { commit: { sha: 'c0ffee', commit: { tree: { sha: 'treesha' } } } } }),
      getTree: async () => ({ data: { truncated: false, tree: [{ path: 'main.go', type: 'blob', size: 10 }, { path: 'cmd', type: 'tree' }, { path: 'sub', type: 'commit' }] } }),
      request: async () => ({ data: 'package main' })
    });
    const gh = new GithubProvider('tok', oct);
    expect(await gh.getRepo('Acme', 'Widgets')).toMatchObject({ fullName: 'Acme/Widgets', defaultBranch: 'trunk', stars: 12, visibility: 'public', language: 'Go', empty: false });
    const tree = await gh.getTree('Acme', 'Widgets', 'trunk');
    expect(tree.commitSha).toBe('c0ffee');
    expect(tree.entries).toEqual([{ path: 'main.go', type: 'file', size: 10 }, { path: 'cmd', type: 'dir' }]); // submodules ignored
    expect(await gh.getFile('Acme', 'Widgets', 'main.go', 'trunk')).toBe('package main');
  });
  it('treats a missing file as null but surfaces other failures', async () => {
    expect(await new GithubProvider(undefined, fakeOctokit({})).getFile('a', 'b', 'x', 'main')).toBeNull();
    await expect(new GithubProvider(undefined, fakeOctokit({ request: async () => { throw httpError(403, 'rate limit exceeded', { 'x-ratelimit-remaining': '0' }); } })).getFile('a', 'b', 'x', 'main')).rejects.toMatchObject({ code: 'GITHUB_RATE_LIMITED' });
  });
  it('does not retry client errors', async () => {
    const oct = fakeOctokit({});
    await expect(new GithubProvider(undefined, oct).getRepo('a', 'b')).rejects.toMatchObject({ code: 'REPOSITORY_NOT_FOUND' });
    expect((oct.repos.get as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
  });
  it('retries transient failures a bounded number of times, then gives up', async () => {
    const get = vi.fn(async () => { throw httpError(502); });
    const oct = { repos: { get }, git: {}, request: vi.fn() } as unknown as Octokit;
    await expect(new GithubProvider(undefined, oct).getRepo('a', 'b')).rejects.toMatchObject({ code: 'GITHUB_UNAVAILABLE' });
    expect(get).toHaveBeenCalledTimes(3); // 1 try + 2 retries
  }, 15_000);
  it('recovers when a transient failure clears', async () => {
    let n = 0;
    const get = vi.fn(async () => {
      if (n++ === 0) throw httpError(503);
      return { data: { owner: { login: 'a' }, name: 'b', full_name: 'a/b', html_url: 'u', description: null, default_branch: 'main', language: null, stargazers_count: 0, private: false, size: 1 } };
    });
    const oct = { repos: { get }, git: {}, request: vi.fn() } as unknown as Octokit;
    expect((await new GithubProvider(undefined, oct).getRepo('a', 'b')).fullName).toBe('a/b');
    expect(get).toHaveBeenCalledTimes(2);
  });
  it('flags empty repositories', async () => {
    const oct = fakeOctokit({ get: async () => ({ data: { owner: { login: 'a' }, name: 'b', full_name: 'a/b', html_url: 'u', description: null, default_branch: 'main', language: null, stargazers_count: 0, private: false, size: 0 } }) });
    expect((await new GithubProvider(undefined, oct).getRepo('a', 'b')).empty).toBe(true);
  });
});

describe('GroqProvider (injected fetch)', () => {
  const cfg = (over = {}) => ({ apiKey: 'gsk_TESTKEY1234567890', model: 'some-model', baseUrl: 'https://api.groq.com/openai/v1/', timeoutMs: 5000, maxOutputTokens: 512, ...over });
  const ok = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }], model: 'served-model', usage: { prompt_tokens: 3, completion_tokens: 4 } }), { status: 200 });

  it('sends a bounded JSON request to the configured model and parses the reply', async () => {
    const f = vi.fn(async () => ok('{"a":1}'));
    const r = await new GroqProvider(cfg(), f as never).complete({ system: 'S', user: 'U', maxTokens: 100, json: true });
    expect(r).toMatchObject({ text: '{"a":1}', model: 'served-model', usage: { promptTokens: 3, completionTokens: 4 } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model: 'some-model', max_tokens: 100, response_format: { type: 'json_object' } });
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(['system', 'user']);
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer gsk_TESTKEY1234567890');
  });
  it('reports not-configured without a key or model, and never calls the network', async () => {
    const f = vi.fn();
    await expect(new GroqProvider(cfg({ apiKey: undefined }), f as never).complete({ system: '', user: '', maxTokens: 1, json: false })).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
    await expect(new GroqProvider(cfg({ model: undefined }), f as never).complete({ system: '', user: '', maxTokens: 1, json: false })).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
    expect(new GroqProvider(cfg({ model: undefined }), f as never).configured).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it.each([
    [401, 'AI_NOT_CONFIGURED'], [403, 'AI_NOT_CONFIGURED'], [404, 'AI_NOT_CONFIGURED'], [429, 'AI_RATE_LIMITED'], [500, 'AI_UNAVAILABLE'], [503, 'AI_UNAVAILABLE']
  ])('maps HTTP %i → %s without forwarding the provider body', async (status, code) => {
    const f = vi.fn(async () => new Response('{"error":"echoed prompt with secret gsk_LEAKLEAKLEAKLEAK"}', { status }));
    const err = (await new GroqProvider(cfg(), f as never).complete({ system: '', user: '', maxTokens: 1, json: false }).then(() => null, (e: unknown) => e)) as AppError;
    expect(err).toMatchObject({ code });
    expect(JSON.stringify(err.message + (err.hint ?? ''))).not.toMatch(/gsk_|echoed/);
  });
  it('maps network failures and timeouts to AI_UNAVAILABLE', async () => {
    const down = new GroqProvider(cfg(), (async () => { throw new TypeError('fetch failed'); }) as never);
    await expect(down.complete({ system: '', user: '', maxTokens: 1, json: false })).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    const slow = new GroqProvider(cfg({ timeoutMs: 1000 }), ((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal!.addEventListener('abort', () => rej(Object.assign(new Error('t'), { name: 'TimeoutError' }))))) as never);
    await expect(slow.complete({ system: '', user: '', maxTokens: 1, json: false })).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', message: expect.stringMatching(/timed out/) });
  }, 10_000);
  it('rejects empty or unreadable provider responses and redacts secrets in model text', async () => {
    const empty = new GroqProvider(cfg(), (async () => new Response(JSON.stringify({ choices: [] }), { status: 200 })) as never);
    await expect(empty.complete({ system: '', user: '', maxTokens: 1, json: false })).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE' });
    const junk = new GroqProvider(cfg(), (async () => new Response('<html>', { status: 200 })) as never);
    await expect(junk.complete({ system: '', user: '', maxTokens: 1, json: false })).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE' });
    const leaky = new GroqProvider(cfg(), (async () => ok('key is gsk_ABCDEFGHIJKLMNOPQRSTUV')) as never);
    expect((await leaky.complete({ system: '', user: '', maxTokens: 1, json: false })).text).toBe('key is gsk_[REDACTED]');
  });
  it('lists models sorted, and requires a key', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'zeta' }, { id: 'alpha' }, {}] }), { status: 200 }));
    expect(await new GroqProvider(cfg(), f as never).listModels()).toEqual(['alpha', 'zeta']);
    await expect(new GroqProvider(cfg({ apiKey: undefined }), f as never).listModels()).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
  });
});

describe('toAiStatus / notConfiguredReason', () => {
  it('maps AI errors to UI statuses and refuses to disguise other errors', () => {
    expect(toAiStatus(new AppError('AI_RATE_LIMITED', 'm'))).toMatchObject({ state: 'unavailable' });
    expect(toAiStatus(new AppError('AI_INVALID_RESPONSE', 'm'))).toMatchObject({ state: 'invalid_output' });
    expect(toAiStatus(new AppError('PATCH_INVALID', 'm'))).toBeNull();
    expect(toAiStatus(new TypeError('x'))).toBeNull();
  });
  it('names exactly which variables are missing', () => {
    expect(notConfiguredReason(testConfig())).toMatch(/GROQ_API_KEY and GROQ_MODEL/);
    expect(notConfiguredReason(testConfig({ GROQ_API_KEY: 'k' }))).toMatch(/missing GROQ_MODEL/);
  });
});

describe('config', () => {
  it('has safe defaults and parses lists', () => {
    const c = loadConfig({} as NodeJS.ProcessEnv);
    expect(c.port).toBe(8787);
    expect(c.allowFixtureExecution).toBe(true);
    expect(c.corsOrigins).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173']);
    expect(c.groq.model).toBeUndefined(); // the model is never hardcoded
    expect(loadConfig({ CORS_ORIGINS: 'https://a.com, https://b.com' } as NodeJS.ProcessEnv).corsOrigins).toEqual(['https://a.com', 'https://b.com']);
  });
  it('rejects invalid values with a readable error', () => {
    expect(() => loadConfig({ PORT: 'abc' } as NodeJS.ProcessEnv)).toThrow(ConfigError);
    expect(() => loadConfig({ GROQ_BASE_URL: 'nope' } as NodeJS.ProcessEnv)).toThrow(/GROQ_BASE_URL/);
    expect(() => loadConfig({ ALLOW_FIXTURE_EXECUTION: 'maybe' } as NodeJS.ProcessEnv)).toThrow(/ALLOW_FIXTURE_EXECUTION/);
  });
  it('treats blank credentials as unset', () => {
    expect(loadConfig({ GROQ_API_KEY: '  ', GROQ_MODEL: '', PORT: '' } as NodeJS.ProcessEnv)).toMatchObject({ port: 8787, groq: { apiKey: undefined, model: undefined } });
  });
});

describe('redact', () => {
  it('removes Groq, GitHub and bearer credentials', () => {
    const out = redact('gsk_ABCDEFGHIJKLMNOP ghp_ABCDEFGHIJKLMNOPQRSTUVWX github_pat_ABCDEFGHIJKLMNOPQRSTUVWX Bearer abcdefghijklmnop');
    expect(out).not.toMatch(/ABCDEFGH|abcdefgh/);
  });
});
