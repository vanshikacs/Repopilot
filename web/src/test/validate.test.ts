import { describe, expect, it } from 'vitest';
import { validateRepoUrl } from '../lib/validate';

describe('validateRepoUrl', () => {
  it('accepts a normal repository URL', () => {
    expect(validateRepoUrl(' https://github.com/vitejs/vite ')).toEqual({ ok: true, url: 'https://github.com/vitejs/vite' });
  });
  it.each([
    ['', /Enter/],
    ['not a url', /not a valid URL/],
    ['http://github.com/a/b', /https/],
    ['https://gitlab.com/a/b', /github\.com/],
    ['https://user:pw@github.com/a/b', /credentials/],
    ['https://github.com/a', /owner and the repository/],
    ['https://github.com/a/b/tree/main', /root URL/],
    ['https://github.com/a/b?x=1', /query/]
  ])('rejects %s', (input, msg) => {
    const r = validateRepoUrl(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(msg);
  });
});
