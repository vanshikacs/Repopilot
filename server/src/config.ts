import { z } from 'zod';
import { fileURLToPath } from 'node:url';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  NODE_ENV: z.string().default('development'),
  GROQ_API_KEY: z.string().trim().min(1).optional(),
  GROQ_MODEL: z.string().trim().min(1).optional(),
  GROQ_BASE_URL: z.string().url().default('https://api.groq.com/openai/v1'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(45000),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(8192).default(2048),
  GITHUB_TOKEN: z.string().trim().min(1).optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  ALLOW_FIXTURE_EXECUTION: z.enum(['true', 'false']).default('true'),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  LOG_REQUESTS: z.enum(['true', 'false']).default('true'),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(10).max(10000).default(240),
  HEAVY_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(1000).default(30),
  FIXTURE_DIR: z.string().optional(),
  MAX_WORKSPACES: z.coerce.number().int().min(1).max(500).default(30),
  WORKSPACE_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(120)
});

export interface Config {
  port: number;
  nodeEnv: string;
  groq: { apiKey?: string; model?: string; baseUrl: string; timeoutMs: number; maxOutputTokens: number };
  githubToken?: string;
  corsOrigins: string[];
  allowFixtureExecution: boolean;
  trustProxy: boolean;
  logRequests: boolean;
  rateLimitPerMinute: number;
  heavyRateLimitPerMinute: number;
  fixtureDir: string;
  referencePatchPath: string;
  maxWorkspaces: number;
  workspaceTtlMs: number;
  limits: {
    maxFilesFetched: number;
    maxFileBytes: number;
    maxTotalBytes: number;
    maxTreeEntries: number;
    maxPatchFiles: number;
    maxPatchChangedLines: number;
    maxContextChars: number;
  };
}

export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // A blank value (e.g. "GROQ_API_KEY=" copied from .env.example) means "not set", not "invalid".
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => typeof v !== 'string' || v.trim() !== ''));
  const parsed = EnvSchema.safeParse(cleaned);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new ConfigError(`Invalid environment configuration: ${problems}`);
  }
  const e = parsed.data;
  const defaultFixture = fileURLToPath(new URL('../../fixtures/task-manager', import.meta.url));
  const fixtureDir = e.FIXTURE_DIR ?? defaultFixture;
  return {
    port: e.PORT,
    nodeEnv: e.NODE_ENV,
    groq: { apiKey: e.GROQ_API_KEY, model: e.GROQ_MODEL, baseUrl: e.GROQ_BASE_URL, timeoutMs: e.AI_TIMEOUT_MS, maxOutputTokens: e.AI_MAX_OUTPUT_TOKENS },
    githubToken: e.GITHUB_TOKEN,
    corsOrigins: e.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    allowFixtureExecution: e.ALLOW_FIXTURE_EXECUTION === 'true',
    trustProxy: e.TRUST_PROXY === 'true',
    logRequests: e.LOG_REQUESTS === 'true',
    rateLimitPerMinute: e.RATE_LIMIT_PER_MINUTE,
    heavyRateLimitPerMinute: e.HEAVY_RATE_LIMIT_PER_MINUTE,
    fixtureDir,
    referencePatchPath: `${fixtureDir}.reference.patch`,
    maxWorkspaces: e.MAX_WORKSPACES,
    workspaceTtlMs: e.WORKSPACE_TTL_MINUTES * 60_000,
    limits: {
      maxFilesFetched: 60,
      maxFileBytes: 100_000,
      maxTotalBytes: 1_500_000,
      maxTreeEntries: 5000,
      maxPatchFiles: 5,
      maxPatchChangedLines: 400,
      maxContextChars: 24_000
    }
  };
}
