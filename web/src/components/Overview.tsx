import { GitBranch, Star } from 'lucide-react';
import { useStore } from '../lib/state';
import { AiNotice, Badge, BasisBadge, Card, EmptyState, EvidenceRef, FileLink } from './ui';

export function Overview() {
  const { analysis } = useStore();
  const ws = analysis.data;
  if (!ws) return null;
  const { facts, narrative, repo } = ws;
  const nothing = facts.stats.filesAnalyzed === 0;
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{repo.fullName}</h2>
            <p className="text-muted">{repo.description ?? 'No description provided.'}</p>
          </div>
          <Badge tone={ws.source === 'fixture' ? 'accent' : 'ok'}>{ws.sourceLabel}</Badge>
        </div>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex items-center gap-1"><GitBranch className="h-4 w-4 text-muted" aria-hidden /><dt className="sr-only">Default branch</dt><dd>{ws.ref}</dd></div>
          <div><dt className="inline text-muted">Language: </dt><dd className="inline">{repo.language ?? 'unknown'}</dd></div>
          <div className="flex items-center gap-1"><Star className="h-4 w-4 text-muted" aria-hidden /><dt className="sr-only">Stars</dt><dd>{repo.stars ?? 'n/a'}</dd></div>
          <div><dt className="inline text-muted">Visibility: </dt><dd className="inline">{repo.visibility}</dd></div>
          <div><dt className="inline text-muted">Analysed: </dt><dd className="inline">{facts.stats.filesAnalyzed} of {facts.stats.filesInTree} files{ws.fromCache ? ' (cached snapshot)' : ''}</dd></div>
          {ws.commitSha && ws.source === 'live' && <div><dt className="inline text-muted">Commit: </dt><dd className="inline font-mono">{ws.commitSha.slice(0, 7)}</dd></div>}
        </dl>
      </Card>

      {nothing && <EmptyState title="Nothing to analyse">None of this repository's files could be analysed (binary, vendored, too large or an unsupported type), so there is no overview to build.</EmptyState>}

      {!nothing && (
        <Card title="What this project is">
          {narrative.status === 'used' && narrative.data ? (
            <div className="space-y-3">
              <p><span className="font-medium">Purpose. </span>{narrative.data.purpose}</p>
              <p><span className="font-medium">Problem it solves. </span>{narrative.data.problem}</p>
              <p><span className="font-medium">Architecture. </span>{narrative.data.architecture}</p>
              {narrative.data.beginnerFocus.length > 0 && (
                <div><p className="font-medium">Where a beginner should look first</p><ul className="list-disc pl-5 text-muted">{narrative.data.beginnerFocus.map((b) => <li key={b}>{b}</li>)}</ul></div>
              )}
              {narrative.data.claims.length > 0 && (
                <div>
                  <p className="mb-1 font-medium">Claims and their evidence</p>
                  <ul className="space-y-2">
                    {narrative.data.claims.map((c) => (
                      <li key={c.text} className="rounded-md border border-line p-2">
                        <div className="flex flex-wrap items-center gap-2"><BasisBadge basis={c.basis} />{c.refs.map((r) => <EvidenceRef key={`${r.path}${r.startLine}`} r={r} />)}</div>
                        <p className="mt-1">{c.text}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-xs text-muted">AI-written summary ({narrative.status === 'used' ? 'validated against the analysed files' : ''}). Citations marked unverified did not match a real file or line range.</p>
            </div>
          ) : (
            <AiNotice status={{ state: narrative.status, message: narrative.message }} />
          )}
        </Card>
      )}

      {!nothing && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Technology stack (extracted from files, not AI)">
            <ul className="space-y-1">
              {facts.stack.languages.map((l) => <li key={l.name}>{l.name} <span className="text-muted">· {l.files} file(s)</span></li>)}
              {facts.stack.frameworks.map((f) => <li key={f.name} className="flex items-center gap-2">{f.name} <BasisBadge basis={f.basis} /><EvidenceRef r={{ ...f.ref, verified: true }} /></li>)}
              {facts.stack.packageManagers.length > 0 && <li className="text-muted">Package manager: {facts.stack.packageManagers.join(', ')}</li>}
            </ul>
          </Card>
          <Card title="Likely entry points">
            {facts.entryPoints.length === 0 ? <p className="text-muted">No entry point could be identified with the supported conventions.</p> : (
              <ul className="space-y-2">{facts.entryPoints.map((e) => <li key={e.path}><div className="flex items-center gap-2"><FileLink path={e.path} /><BasisBadge basis={e.basis} /></div><p className="text-muted">{e.reason}</p></li>)}</ul>
            )}
          </Card>
          <Card title="Key dependencies">
            {facts.keyDependencies.length === 0 ? <p className="text-muted">None declared in the retrieved manifests.</p> : (
              <ul className="flex flex-wrap gap-2">{facts.keyDependencies.slice(0, 24).map((d) => <li key={`${d.section}${d.name}`} className="rounded border border-line px-2 py-0.5 font-mono text-xs">{d.name}{d.version ? ` ${d.version}` : ''}</li>)}</ul>
            )}
          </Card>
          <Card title="Documented commands">
            {facts.commands.length === 0 ? <p className="text-muted">No scripts or commands were found in the retrieved files.</p> : (
              <ul className="space-y-1">{facts.commands.map((c) => <li key={c.name}><code className="rounded bg-raised px-1">{c.command}</code> <span className="text-muted">— {c.note}</span></li>)}</ul>
            )}
            <p className="mt-2 text-xs text-muted">These come from project files. RepoPilot has not run them on this repository.</p>
          </Card>
          <Card title="Major directories">
            {facts.directories.length === 0 ? <p className="text-muted">All files are at the repository root.</p> : <ul>{facts.directories.map((d) => <li key={d.path}><code>{d.path}/</code> <span className="text-muted">· {d.files} file(s)</span></li>)}</ul>}
          </Card>
          {facts.readme && (
            <Card title={`README excerpt (${facts.readme.path})`}>
              {/* Rendered as plain text on purpose: repository Markdown is untrusted input. */}
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">{facts.readme.excerpt}{facts.readme.truncated ? '\n…' : ''}</pre>
            </Card>
          )}
        </div>
      )}

      <Card title="Analysis limitations">
        <ul className="list-disc space-y-1 pl-5 text-muted">{facts.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        <p className="mt-2 text-xs text-muted">Not yet verified: RepoPilot has not installed, built or run this project.</p>
      </Card>
    </div>
  );
}
