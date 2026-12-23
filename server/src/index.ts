import { createApp, createDefaultDeps } from './app.js';
import { ConfigError, loadConfig } from './config.js';

for (const envPath of ['server/.env', '.env', '../server/.env']) {
  try {
    (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.(envPath);
    break;
  } catch {
    // try next path
  }
}

try {
  const config = loadConfig();
  const deps = createDefaultDeps(config);
  const app = createApp(deps);
  app.listen(config.port, () => {
    console.log(
      JSON.stringify({
        msg: 'RepoPilot server started',
        port: config.port,
        ai: deps.ai.configured ? { configured: true, model: deps.ai.model } : { configured: false },
        githubAuthenticated: Boolean(config.githubToken),
        fixtureExecution: config.allowFixtureExecution
      })
    );
  });
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}
