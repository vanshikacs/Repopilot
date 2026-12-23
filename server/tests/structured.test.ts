import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { extractJson, runStructured } from '../src/services/ai/structured.js';
import { enforceBasis } from '../src/services/ai/tasks.js';
import { AppError } from '../src/lib/errors.js';
import { ChatAnswerSchema, DiagnosisModelSchema, PatchModelSchema } from '../src/schemas/index.js';
import { MockAI } from './helpers.js';

const Schema = z.object({ a: z.number(), b: z.string().default('x') });

describe('extractJson', () => {
  it('parses plain, fenced, and prose-wrapped JSON', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(extractJson('Sure! Here you go: {"a":3,"s":"}{"} thanks')).toEqual({ a: 3, s: '}{' });
  });
  it('returns undefined for non-JSON', () => {
    expect(extractJson('no json here')).toBeUndefined();
    expect(extractJson('{"a": ')).toBeUndefined();
  });
});

describe('runStructured', () => {
  it('returns validated data and applies schema defaults', async () => {
    const ai = new MockAI(['{"a":1}']);
    const { data, meta } = await runStructured({ ai, system: 's', user: 'u', schema: Schema, maxTokens: 100 });
    expect(data).toEqual({ a: 1, b: 'x' });
    expect(meta.attempts).toBe(1);
  });
  it('retries once on malformed output, telling the model why, then succeeds', async () => {
    const ai = new MockAI(['not json', '{"a":2}']);
    const { data, meta } = await runStructured({ ai, system: 's', user: 'u', schema: Schema, maxTokens: 100 });
    expect(data.a).toBe(2);
    expect(meta.attempts).toBe(2);
    expect(ai.calls[1]!.user).toMatch(/previous reply could not be used/);
  });
  it('fails with AI_INVALID_RESPONSE after bounded attempts and never returns unvalidated output', async () => {
    const ai = new MockAI(['{"a":"wrong"}', '{"a":"still wrong"}', '{"a":3}']);
    await expect(runStructured({ ai, system: 's', user: 'u', schema: Schema, maxTokens: 100 })).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE' });
    expect(ai.calls).toHaveLength(2); // bounded: the third scripted reply is never requested
  });
  it('does not retry configuration or rate-limit failures', async () => {
    for (const code of ['AI_NOT_CONFIGURED', 'AI_RATE_LIMITED'] as const) {
      const ai = new MockAI([() => { throw new AppError(code, 'x'); }, '{"a":1}']);
      await expect(runStructured({ ai, system: 's', user: 'u', schema: Schema, maxTokens: 100 })).rejects.toMatchObject({ code });
      expect(ai.calls).toHaveLength(1);
    }
  });
});

describe('model-output schemas', () => {
  it('require what the UI depends on', () => {
    expect(ChatAnswerSchema.safeParse({ answer: 'x', basis: 'confirmed' }).success).toBe(true);
    expect(ChatAnswerSchema.safeParse({ answer: 'x', basis: 'certain' }).success).toBe(false);
    expect(DiagnosisModelSchema.safeParse({ reportedBehavior: { expected: '', actual: '', reproduction: '' }, candidates: [], nextInvestigation: '' }).success).toBe(false);
    expect(PatchModelSchema.safeParse({ summary: 's', rootCauseHypothesis: 'r', changes: [], diff: 'd' }).success).toBe(false);
  });
});

describe('enforceBasis', () => {
  it('downgrades "confirmed" claims that have no verified reference', () => {
    expect(enforceBasis('confirmed', [{ path: 'a', verified: false }])).toBe('unverified');
    expect(enforceBasis('confirmed', [])).toBe('unverified');
    expect(enforceBasis('confirmed', [{ path: 'a', verified: true }])).toBe('confirmed');
    expect(enforceBasis('inferred', [])).toBe('inferred');
  });
});
