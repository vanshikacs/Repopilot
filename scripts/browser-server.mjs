import express from 'express';
import { resolve } from 'node:path';
import { createApp, createDefaultDeps } from '../server/dist/app.js';
import { loadConfig } from '../server/dist/config.js';

// Exercise the production bundle against the real API with an explicit, keyless test configuration.
const host = '127.0.0.1',
  port = 4179;
const settings = loadConfig({ CORS_ORIGINS: 'http://' + host + ':' + port, LOG_REQUESTS: 'false' });
const app = express();
app.use(express.static(resolve('web/dist')));
app.get('/workspace', (_req, res) => res.sendFile(resolve('web/dist/index.html')));
app.use(createApp(createDefaultDeps(settings)));
export default async function start() {
  const listener = await new Promise((done, fail) => {
    const http = app.listen(port, host, () => done(http));
    http.once('error', fail);
  });
  return () =>
    new Promise((done) => {
      listener.close(done);
      listener.closeAllConnections();
    });
}
