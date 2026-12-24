import request from 'supertest';
import { it, expect } from 'vitest';
import { FakeGithub, makeHarness, testConfig } from './helpers.js';
import { buildSnapshot } from '../src/services/analysis/analyze.js';

it('all file reads use the commit resolved before the branch moved', async () => {
  const gh = new FakeGithub({ 'a.ts': '1', 'b.ts': '2' });
  const revisions: string[] = [];
  const provider = {
    source: gh.source,
    getRepo: gh.getRepo.bind(gh),
    getTree: gh.getTree.bind(gh),
    getFile: async (_owner: string, _name: string, path: string, ref: string) => {
      revisions.push(ref);
      if (path === 'a.ts') return null;
      return ref === 'abc123' ? 'original' : 'branch advanced';
    },
  };
  const { snapshot } = await buildSnapshot(provider, 'immutable', 'example', testConfig());
  expect(revisions).toEqual(['abc123', 'abc123']);
  expect(snapshot.files['b.ts']?.content).toBe('original');
  expect(snapshot.limits.notes.join(' ')).toContain('unavailable at the resolved revision');
});
it('binds implicit and explicit verification to this workspace and selected patch', async () => {
  const { app, deps } = makeHarness();
  const workspace = async () =>
    '/api/repositories/' +
    (await request(app).post('/api/repositories/analyze').send({ demo: true }).expect(201)).body.id;
  const base = await workspace(),
    other = await workspace();
  const patch = async (b: string) =>
    (
      await request(app)
        .post(b + '/patch')
        .send({ source: 'reference' })
        .expect(201)
    ).body.id;
  const first = await patch(base),
    second = await patch(base),
    foreign = await patch(other);
  const ver = (
    await request(app)
      .post(base + '/verify')
      .send({ patchId: first, execute: false })
      .expect(201)
  ).body.id;
  const draft = (b: string, patchId: string, verificationId?: string) =>
    request(app)
      .post(b + '/contribution-draft')
      .send({ kind: 'pull_request', patchId, verificationId });
  await draft(base, first, ver).expect(201);
  await draft(base, second, ver).expect(400);
  await draft(other, foreign, ver).expect(400);
  const none = await draft(base, second).expect(201);
  expect(none.body.verificationLabel).toMatch(/not|unverified/i);
  const ws = deps.store.get(base.split('/').at(-1)!);
  ws.snapshot.files['src/storage.js']!.content += '\n// changed snapshot';
  await draft(base, first, ver).expect(400);
  const stale = await draft(base, first).expect(201);
  expect(stale.body.verificationLabel).toMatch(/not|unverified/i);
});
