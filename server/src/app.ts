import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Config } from './config.js';
import { Semaphore } from './lib/concurrency.js';
import { accessLog, errorHandler, globalLimiter, notFound, requestId } from './middleware/index.js';
import { createApiRouter } from './routes/api.js';
import { GroqProvider } from './services/ai/groq.js';
import type { AIProvider } from './services/ai/provider.js';
import { FixtureProvider } from './services/github/fixtureProvider.js';
import { GithubProvider } from './services/github/githubProvider.js';
import type { RepoProvider } from './services/github/provider.js';
import { TrustedNodeTestRunner, type TestRunner } from './services/verification/runner.js';
import { WorkspaceStore } from './store.js';

export interface AppDeps {
  config: Config;
  ai: AIProvider;
  github: RepoProvider;
  fixture: RepoProvider;
  runner: TestRunner;
  store: WorkspaceStore;
  analyzeGate: Semaphore;
}

export function createDefaultDeps(config: Config): AppDeps {
  return {
    config,
    ai: new GroqProvider(config.groq),
    github: new GithubProvider(config.githubToken),
    fixture: new FixtureProvider(config.fixtureDir),
    runner: new TrustedNodeTestRunner(),
    store: new WorkspaceStore(config.maxWorkspaces, config.workspaceTtlMs),
    analyzeGate: new Semaphore(3, 6)
  };
}

export function createApp(deps: AppDeps): Express {
  const { config } = deps;
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(requestId);
  app.use(accessLog(config.logRequests));
  app.use(helmet());
  // CORS only controls which browser origins may read responses. It is NOT authentication.
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
      methods: ['GET', 'POST'],
      maxAge: 600
    })
  );
  app.use(express.json({ limit: '64kb' }));
  app.use(globalLimiter(config.rateLimitPerMinute));

  app.use('/api', createApiRouter(deps));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
