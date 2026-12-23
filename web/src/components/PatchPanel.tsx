import { ShieldCheck } from 'lucide-react';
import { useStore } from '../lib/state';
import { Badge, Button, Card, Check, EmptyState, ErrorState, FileLink, Spinner } from './ui';

export function DiffViewer({ diff }: { diff: string }) {
  const lines = diff.split('\n');
  return (
    <pre className="max-h-[480px] overflow-auto rounded-md border border-line bg-panel text-xs" tabIndex={0} aria-label="Unified diff">
      {lines.map((l, i) => {
        const kind = l.startsWith('+++') || l.startsWith('---') ? 'meta' : l.startsWith('@@') ? 'hunk' : l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : 'ctx';
        const bg = kind === 'add' ? 'bg-[var(--add-bg)]' : kind === 'del' ? 'bg-[var(--del-bg)]' : '';
        const sign = kind === 'add' ? 'added' : kind === 'del' ? 'removed' : '';
        return (
          <div key={i} className={`px-3 ${bg} ${kind === 'hunk' ? 'text-accent' : kind === 'meta' ? 'font-semibold text-muted' : ''}`}>
            {sign && <span className="sr-only">{sign}: </span>}{l || ' '}
          </div>
        );
      })}
    </pre>
  );
}

export function PatchPanel() {
  const { analysis, patch, proposePatch, runVerification, setTab, diagnosis } = useStore();
  const ws = analysis.data;
  if (!ws) return null;
  if (patch.status === 'idle') {
    return <EmptyState title="No patch proposed yet" action={<Button variant="primary" onClick={() => setTab('diagnose')}>Go to Diagnose</Button>}>Diagnose a problem first, then propose a patch from the diagnosis.{!diagnosis.data && ''}</EmptyState>;
  }
  if (patch.status === 'loading') return <Spinner label="Generating and validating the patch" />;
  if (patch.status === 'error' && patch.error) {
    const rejected = (patch.error.details as { rejectedDiff?: string } | undefined)?.rejectedDiff;
    return (
      <div className="space-y-3">
        <ErrorState error={patch.error} title={patch.error.code === 'PATCH_INVALID' ? 'Patch rejected by validation' : 'Could not propose a patch'} onRetry={() => void proposePatch('ai')} />
        {rejected && <details><summary className="cursor-pointer text-sm text-muted">Show the rejected diff (not usable)</summary><pre className="mt-2 max-h-72 overflow-auto rounded bg-raised p-2 text-xs">{rejected}</pre></details>}
      </div>
    );
  }
  const p = patch.data;
  if (!p) return null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={p.origin === 'ai' ? 'accent' : 'neutral'}>{p.origin === 'ai' ? 'AI-generated proposal' : 'Reference patch (not AI)'}</Badge>
        <Badge tone="warn">Proposed — not applied, not verified</Badge>
        <Badge tone={p.validation.ok ? 'ok' : 'bad'}>{p.validation.ok ? 'Diff validated' : 'Diff invalid'}</Badge>
      </div>
      <p className="text-sm text-muted">{p.originLabel}</p>

      <Card title="Problem and root-cause hypothesis">
        <p className="font-medium">{p.summary}</p>
        <p className="mt-1"><span className="font-medium">Hypothesis (unconfirmed): </span>{p.rootCauseHypothesis}</p>
      </Card>

      <Card title={`Unified diff · +${p.additions} −${p.deletions} in ${p.files.length} file(s)`} actions={<span className="flex gap-1">{p.files.map((f) => <FileLink key={f.path} path={f.path} />)}</span>}>
        <DiffViewer diff={p.diff} />
        {p.hunkHeadersNormalised && <p className="mt-2 text-xs text-muted">Hunk line counts in the model's diff were recomputed; every hunk still had to match the real file exactly.</p>}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Proposed changes"><ul className="space-y-1">{p.changes.map((c) => <li key={c.path}><code>{c.path}</code> — {c.description}</li>)}</ul>{p.whyItMightWork && <p className="mt-2 text-muted"><span className="font-medium text-ink">Why it might work: </span>{p.whyItMightWork}</p>}</Card>
        <Card title="Validation checks (static)"><ul className="space-y-1">{p.validation.checks.map((c) => <Check key={c.id} status={c.status}><span className="font-medium">{c.label}.</span> <span className="text-muted">{c.detail}</span></Check>)}</ul></Card>
        <Card title="Tests that should be run">{p.testsToRun.length ? <ul className="list-disc pl-5">{p.testsToRun.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="text-muted">None suggested.</p>}</Card>
        <Card title="Potential regressions">{p.regressions.length ? <ul className="list-disc pl-5">{p.regressions.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="text-muted">None identified (that does not mean none exist).</p>}</Card>
      </div>

      <div className="flex justify-end"><Button variant="primary" onClick={() => { setTab('verify'); void runVerification(true); }}><ShieldCheck className="h-4 w-4" aria-hidden /> Verify this patch</Button></div>
    </div>
  );
}
