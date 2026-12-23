import { describe, expect, it } from 'vitest';
import { parseGithubRepoUrl } from '../src/lib/repoUrl.js';

describe('parseGithubRepoUrl', () => {
  it.each([
    ['https://github.com/facebook/react', 'facebook', 'react'],
    ['https://github.com/facebook/react/', 'facebook', 'react'],
    ['https://github.com/facebook/react.git', 'facebook', 'react'],
    ['  https://www.github.com/a-b/c.d_e  ', 'a-b', 'c.d_e']
  ])('accepts %s', (input, owner, name) => {
    const r = parseGithubRepoUrl(input);
    expect(r.owner).toBe(owner);
    expect(r.name).toBe(name);
    expect(r.url).toBe(`https://github.com/${owner}/${name}`);
  });

  it.each([
    ['', 'empty'],
    ['not a url', 'no scheme'],
    ['http://github.com/a/b', 'http'],
    ['ftp://github.com/a/b', 'ftp'],
    ['javascript:alert(1)', 'js scheme'],
    ['file:///etc/passwd', 'file scheme'],
    ['https://gitlab.com/a/b', 'other host'],
    ['https://github.com.evil.com/a/b', 'lookalike host'],
    ['https://evil.com/github.com/a/b', 'host in path'],
    ['https://user:pw@github.com/a/b', 'credentials'],
    ['https://github.com:8443/a/b', 'port'],
    ['https://github.com/a', 'missing repo'],
    ['https://github.com/', 'missing owner'],
    ['https://github.com/a/b/tree/main', 'deep path'],
    ['https://github.com/a/b?x=1', 'query'],
    ['https://github.com/a/b#readme', 'fragment'],
    ['https://github.com/a/..', 'dot-dot repo'],
    ['https://github.com/-bad/repo', 'bad owner'],
    ['https://github.com/a/b c', 'whitespace'],
    ['https://127.0.0.1/a/b', 'ip host'],
    ['https://github.com/' + 'a'.repeat(300) + '/b', 'too long']
  ])('rejects %s (%s)', (input) => {
    expect(() => parseGithubRepoUrl(input)).toThrowError(expect.objectContaining({ code: 'INVALID_REPOSITORY_URL' }));
  });

  it('rejects non-strings', () => {
    expect(() => parseGithubRepoUrl(42)).toThrow();
    expect(() => parseGithubRepoUrl(undefined)).toThrow();
  });
});
