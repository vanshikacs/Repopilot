import type { Config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import type { AiStatus } from '../diagnosis/diagnose.js';

/** Human-readable reason shown when AI is not configured. */
export function notConfiguredReason(config: Config): string {
  const missing = [!config.groq.apiKey && 'GROQ_API_KEY', !config.groq.model && 'GROQ_MODEL'].filter(Boolean);
  return `AI is not configured (missing ${missing.join(' and ') || 'configuration'}). Showing deterministic analysis only.`;
}

/**
 * Map an AI failure to a status the UI can show. Returns null for errors that are not AI-related
 * (those must propagate, never be disguised as "AI unavailable").
 */
export function toAiStatus(err: unknown): Exclude<AiStatus, { state: 'used' }> | null {
  if (!(err instanceof AppError)) return null;
  switch (err.code) {
    case 'AI_NOT_CONFIGURED': return { state: 'not_configured', message: err.message };
    case 'AI_UNAVAILABLE':
    case 'AI_RATE_LIMITED': return { state: 'unavailable', message: err.message };
    case 'AI_INVALID_RESPONSE': return { state: 'invalid_output', message: err.message };
    default: return null;
  }
}
