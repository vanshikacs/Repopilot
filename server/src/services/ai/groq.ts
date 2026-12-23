import type { Config } from '../../config.js';
import { AppError, redact } from '../../lib/errors.js';
import type { AIProvider, CompletionRequest, CompletionResult } from './provider.js';

/** Typed HTTP client for Groq's OpenAI-compatible chat completions API. The API key never leaves the server. */
export class GroqProvider implements AIProvider {
  readonly name = 'groq';
  readonly model: string | null;
  readonly configured: boolean;
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(cfg: Config['groq'], private readonly fetchImpl: typeof fetch = fetch) {
    this.apiKey = cfg.apiKey;
    this.model = cfg.model ?? null;
    this.baseUrl = cfg.baseUrl.replace(/\/$/, '');
    this.timeoutMs = cfg.timeoutMs;
    this.configured = Boolean(cfg.apiKey && cfg.model);
  }

  private assertConfigured(): void {
    if (!this.apiKey) {
      throw new AppError('AI_NOT_CONFIGURED', 'The AI provider is not configured on the server.', { hint: 'Set GROQ_API_KEY and GROQ_MODEL in the server environment (see .env.example).' });
    }
    if (!this.model) {
      throw new AppError('AI_NOT_CONFIGURED', 'No AI model is selected.', { hint: 'Set GROQ_MODEL to a model available to your Groq account (GET /api/ai/models lists them).' });
    }
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.assertConfigured();
    const started = Date.now();
    const signal = req.signal ? AbortSignal.any([req.signal, AbortSignal.timeout(this.timeoutMs)]) : AbortSignal.timeout(this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.1,
          max_tokens: req.maxTokens,
          ...(req.json ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            { role: 'system', content: req.system },
            { role: 'user', content: req.user }
          ]
        }),
        signal
      });
    } catch (err) {
      const timedOut = (err as Error)?.name === 'TimeoutError' || (err as Error)?.name === 'AbortError';
      throw new AppError('AI_UNAVAILABLE', timedOut ? 'The AI provider timed out.' : 'Could not reach the AI provider.', { hint: 'Try again in a moment.' });
    }

    if (!res.ok) {
      // Raw provider bodies are never forwarded to the client; they may echo prompt content.
      const status = res.status;
      if (status === 401 || status === 403) throw new AppError('AI_NOT_CONFIGURED', 'The AI provider rejected the configured credentials.', { hint: 'Check GROQ_API_KEY on the server.' });
      if (status === 404) throw new AppError('AI_NOT_CONFIGURED', 'The configured AI model was not found for this account.', { hint: 'Set GROQ_MODEL to a model returned by GET /api/ai/models.' });
      if (status === 429) throw new AppError('AI_RATE_LIMITED', 'The AI provider rate limit was reached.', { hint: 'Wait a few seconds and try again.' });
      throw new AppError('AI_UNAVAILABLE', `The AI provider returned an error (HTTP ${status}).`, { hint: 'Try again shortly.' });
    }

    let body: { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number }; model?: string };
    try {
      body = (await res.json()) as typeof body;
    } catch {
      throw new AppError('AI_INVALID_RESPONSE', 'The AI provider returned an unreadable response.');
    }
    const text = body.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || text.length === 0) throw new AppError('AI_INVALID_RESPONSE', 'The AI provider returned an empty response.');
    return {
      text: redact(text),
      model: body.model ?? this.model ?? 'unknown',
      latencyMs: Date.now() - started,
      usage: { promptTokens: body.usage?.prompt_tokens, completionTokens: body.usage?.completion_tokens }
    };
  }

  async listModels(): Promise<string[]> {
    if (!this.apiKey) throw new AppError('AI_NOT_CONFIGURED', 'GROQ_API_KEY is not set.', { hint: 'Set GROQ_API_KEY in the server environment.' });
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/models`, { headers: { authorization: `Bearer ${this.apiKey}` }, signal: AbortSignal.timeout(this.timeoutMs) });
      if (!res.ok) throw new AppError('AI_UNAVAILABLE', `Could not list models (HTTP ${res.status}).`);
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      return (data.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === 'string').sort();
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('AI_UNAVAILABLE', 'Could not reach the AI provider.');
    }
  }
}
