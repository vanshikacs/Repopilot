import type { ZodType, ZodTypeDef } from 'zod';
import { AppError } from '../../lib/errors.js';
import type { AIProvider } from './provider.js';

export interface AiMeta {
  model: string;
  latencyMs: number;
  attempts: number;
  promptChars: number;
}

/** Pull a JSON object out of model text: handles code fences and surrounding prose. Returns undefined if none found. */
export function extractJson(text: string): unknown | undefined {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidates = [trimmed, fenced?.[1]?.trim()].filter((c): c is string => Boolean(c));
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      /* try balanced extraction */
    }
  }
  const start = trimmed.indexOf('{');
  if (start === -1) return undefined;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(trimmed.slice(start, i + 1));
        } catch {
          return undefined;
        }
      }
    }
  }
  return undefined;
}

export interface StructuredOptions<T> {
  ai: AIProvider;
  system: string;
  user: string;
  schema: ZodType<T, ZodTypeDef, unknown>;
  maxTokens: number;
  /** Total attempts including the first. Only malformed/invalid output and transient provider errors are retried. */
  maxAttempts?: number;
}

/**
 * Call the model and return output that has been parsed AND validated against `schema`.
 * Model output is untrusted until this succeeds. At most `maxAttempts` calls are made.
 */
export async function runStructured<T>(opts: StructuredOptions<T>): Promise<{ data: T; meta: AiMeta }> {
  const { ai, system, user, schema, maxTokens, maxAttempts = 2 } = opts;
  let lastProblem = '';
  let totalLatency = 0;
  let model = ai.model ?? 'unknown';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const repair = lastProblem
      ? `\n\nYour previous reply could not be used: ${lastProblem}\nReply again with ONLY one valid JSON object that matches the requested shape. No prose, no code fences.`
      : '';
    let completion;
    try {
      completion = await ai.complete({ system, user: user + repair, maxTokens, json: true });
    } catch (err) {
      // Config errors, auth errors and rate limits are not transient within one request: fail fast.
      if (err instanceof AppError && err.code === 'AI_UNAVAILABLE' && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
        lastProblem = '';
        continue;
      }
      throw err;
    }
    totalLatency += completion.latencyMs;
    model = completion.model;

    const raw = extractJson(completion.text);
    if (raw === undefined) {
      lastProblem = 'the reply was not valid JSON';
      continue;
    }
    const parsed = schema.safeParse(raw);
    if (parsed.success) return { data: parsed.data, meta: { model, latencyMs: totalLatency, attempts: attempt, promptChars: system.length + user.length } };
    lastProblem = `the JSON did not match the required shape (${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'root'}: ${i.message}`).join('; ')})`;
  }
  throw new AppError('AI_INVALID_RESPONSE', 'The AI returned output that did not pass validation.', { hint: 'Try again, or rephrase the request. No unvalidated AI output was used.' });
}
