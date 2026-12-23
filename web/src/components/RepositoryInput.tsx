import { FlaskConical, Github, Server } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { useStore } from '../lib/state';
import type { Health } from '../lib/types';
import { validateRepoUrl } from '../lib/validate';
import { Badge, Button, ErrorState, Spinner } from './ui';

export function RepositoryInput() {
  const { analyze, analysis } = useStore();
  const [url, setUrl] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [health, setHealth] = useState<{ state: 'loading' } | { state: 'ok'; h: Health } | { state: 'down'; e: Error }>({ state: 'loading' });
  const loading = analysis.status === 'loading';

  useEffect(() => {
    const ctrl = new AbortController();
    api.health(ctrl.signal).then((h) => setHealth({ state: 'ok', h }), (e: Error) => e.name !== 'AbortError' && setHealth({ state: 'down', e }));
    return () => ctrl.abort();
  }, []);

  function submit(ev: FormEvent) {
    ev.preventDefault();
    const v = validateRepoUrl(url);
    if (!v.ok) return setProblem(v.message);
    setProblem(null);
    void analyze({ url: v.url });
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Understand a repository, then act on it with evidence.</h1>
        <p className="mt-2 text-muted">Paste a public GitHub repository. RepoPilot retrieves the real files, maps them, answers questions with checkable citations, and shows whether a proposed fix passes the checks that actually ran.</p>
      </div>

      <form onSubmit={submit} className="space-y-3" noValidate>
        <label htmlFor="repo-url" className="block text-sm font-medium">GitHub repository URL</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="repo-url" value={url} onChange={(e) => { setUrl(e.target.value); setProblem(null); }}
            placeholder="https://github.com/OWNER/REPOSITORY" autoComplete="off" spellCheck={false}
            aria-invalid={problem ? true : undefined} aria-describedby={problem ? 'repo-url-err' : undefined}
            className="min-w-0 flex-1 rounded-md border border-line bg-panel px-3 py-2 font-mono text-sm"
          />
          <Button type="submit" variant="primary" disabled={loading} className="px-4 py-2"><Github className="h-4 w-4" aria-hidden /> Analyze</Button>
        </div>
        {problem && <p id="repo-url-err" role="alert" className="text-bad">{problem}</p>}
      </form>

      {loading && <Spinner label="Retrieving and analyzing the repository" />}
      {analysis.status === 'error' && analysis.error && <ErrorState error={analysis.error} title="Could not analyze this repository" onRetry={() => { const v = validateRepoUrl(url); if (v.ok) void analyze({ url: v.url }); }} />}

      <div className="rounded-lg border border-line bg-panel p-4">
        <div className="flex items-start gap-3">
          <FlaskConical className="mt-0.5 h-5 w-5 text-accent" aria-hidden />
          <div className="flex-1">
            <p className="font-semibold">Demo workspace <Badge tone="accent">bundled fixture</Badge></p>
            <p className="text-muted">A tiny task manager that ships with RepoPilot and contains one documented, reproducible persistence bug. It is a local fixture, not a live GitHub repository, and works without network access.</p>
            <Button className="mt-3" variant="secondary" disabled={loading} onClick={() => void analyze({ demo: true })}>Load demo workspace</Button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted" aria-live="polite">
        <Server className="h-4 w-4" aria-hidden />
        {health.state === 'loading' && <span>Checking server…</span>}
        {health.state === 'down' && <span className="text-bad">Server unreachable. {health.e instanceof ApiError ? health.e.hint : ''}</span>}
        {health.state === 'ok' && (
          <>
            <Badge tone="ok">Server online</Badge>
            <Badge tone={health.h.ai.configured ? 'ok' : 'warn'}>{health.h.ai.configured ? `AI: ${health.h.ai.model}` : 'AI not configured'}</Badge>
            <Badge>{health.h.github.authenticated ? 'GitHub: authenticated' : 'GitHub: anonymous (low rate limit)'}</Badge>
          </>
        )}
      </div>
    </div>
  );
}
