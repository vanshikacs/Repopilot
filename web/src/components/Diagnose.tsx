import { Bug, Wrench } from 'lucide-react';
import type { FormEvent } from 'react';
import { useStore } from '../lib/state';
import type { RunResult } from '../lib/types';
import { AiNotice, Badge, Button, Card, ErrorState, EvidenceRef, FileLink, Spinner } from './ui';

export function RunSummary({ run, title }: { run: RunResult; title: string }) {
  const ok = run.exitCode === 0 && run.tests.fail === 0 && run.tests.total > 0;
  return (
    <div className="rounded-md border border-line p-3">
      <p className="flex flex-wrap items-center gap-2 font-medium">{title}<Badge tone={ok ? 'ok' : 'bad'}>{run.tests.pass}/{run.tests.total} passing · {run.tests.fail} failing · exit {run.exitCode ?? 'n/a'}{run.timedOut ? ' · timed out' : ''}</Badge></p>
      {run.failures.map((f) => (
        <p key={f.name} className="mt-1 text-sm">✗ <span className="font-medium">{f.name}</span>{f.message ? <span className="text-muted"> — {f.message}</span> : null} {f.location && <FileLink path={f.location.path} line={f.location.line} />}</p>
      ))}
      <details className="mt-2"><summary className="cursor-pointer text-xs text-muted">Raw test output{run.outputTruncated ? ' (truncated)' : ''}</summary><pre className="mt-1 max-h-56 overflow-auto rounded bg-raised p-2 text-xs">{run.outputExcerpt}</pre></details>
    </div>
  );
}

export function DiagnosePanel() {
  const { analysis, form, setForm, diagnosis, runDiagnosis, proposePatch } = useStore();
  const ws = analysis.data;
  if (!ws) return null;
  const d = diagnosis.data;
  const loading = diagnosis.status === 'loading';
  const valid = form.description.trim().length >= 10;
  const submit = (e: FormEvent) => { e.preventDefault(); if (valid && !loading) void runDiagnosis(); };

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-3 rounded-lg border border-line bg-panel p-4">
        <div>
          <label htmlFor="desc" className="font-medium">What is broken, and how can it be reproduced?</label>
          <textarea id="desc" required minLength={10} maxLength={4000} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-md border border-line bg-bg px-3 py-2" placeholder="Describe the behaviour you see and the steps that trigger it." />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div><label htmlFor="exp" className="font-medium">What did you expect?</label><textarea id="exp" rows={2} maxLength={1000} value={form.expected} onChange={(e) => setForm({ ...form, expected: e.target.value })} className="mt-1 w-full rounded-md border border-line bg-bg px-3 py-2" /></div>
          <div><label htmlFor="err" className="font-medium">Error message or failing test output <span className="text-muted">(optional)</span></label><textarea id="err" rows={2} maxLength={4000} value={form.error} onChange={(e) => setForm({ ...form, error: e.target.value })} className="mt-1 w-full rounded-md border border-line bg-bg px-3 py-2 font-mono text-xs" /></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {ws.execution.fixtureTestsEnabled ? (
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.runReproduction} onChange={(e) => setForm({ ...form, runReproduction: e.target.checked })} /> Run the project's tests first to observe the failure (bundled fixture only)</label>
          ) : <p className="text-sm text-muted">Code from live repositories is never executed here. Paste the error output from your own run for better results.</p>}
          <div className="flex gap-2">
            {ws.demo && <Button onClick={() => setForm({ description: ws.demo!.bugReport.description, expected: ws.demo!.bugReport.expected, error: '', runReproduction: true })}>Use the demo bug report</Button>}
            <Button type="submit" variant="primary" disabled={!valid || loading}><Bug className="h-4 w-4" aria-hidden /> Diagnose</Button>
          </div>
        </div>
      </form>

      {loading && <Spinner label={form.runReproduction && ws.execution.fixtureTestsEnabled ? 'Running the tests and retrieving evidence' : 'Retrieving evidence'} />}
      {diagnosis.status === 'error' && diagnosis.error && <ErrorState error={diagnosis.error} title="Diagnosis failed" onRetry={() => void runDiagnosis()} />}

      {d && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={d.mode === 'ai' ? 'accent' : 'warn'}>{d.mode === 'ai' ? 'AI diagnosis (validated)' : 'Keyword leads only — no AI diagnosis'}</Badge>
            <span className="text-xs text-muted">Confidence labels are not calibrated probabilities.</span>
          </div>
          <AiNotice status={d.aiStatus} />

          <Card title="Reported behaviour">
            <dl className="space-y-1"><div><dt className="inline font-medium">Expected: </dt><dd className="inline">{d.reportedBehavior.expected}</dd></div><div><dt className="inline font-medium">Actual: </dt><dd className="inline">{d.reportedBehavior.actual}</dd></div><div><dt className="inline font-medium">Reproduction: </dt><dd className="inline">{d.reportedBehavior.reproduction}</dd></div></dl>
          </Card>

          <Card title="Observed facts (not hypotheses)">
            {d.observedFacts.length ? <ul className="list-disc space-y-1 pl-5">{d.observedFacts.map((f) => <li key={f}>{f}</li>)}</ul> : <p className="text-muted">None.</p>}
            {d.reproduction?.available && <div className="mt-3"><RunSummary run={d.reproduction.run} title="Real test run on the unpatched fixture" /></div>}
            {d.reproduction && !d.reproduction.available && <p className="mt-2 text-sm text-muted">Reproduction not run: {d.reproduction.reason}</p>}
          </Card>

          <Card title={`Candidate causes (${d.candidates.length})`}>
            {d.candidates.length === 0 ? <p className="text-warn">Evidence insufficient: no relevant code matched. Add file names, function names or error text to the report.</p> : (
              <ol className="space-y-3">
                {d.candidates.map((c, i) => (
                  <li key={c.id} className="rounded-md border border-line p-3">
                    <p className="flex flex-wrap items-center gap-2 font-medium">{i + 1}. {c.summary}<Badge tone={c.confidence === 'high' ? 'ok' : c.confidence === 'medium' ? 'accent' : 'warn'}>{c.confidence} confidence (model label)</Badge></p>
                    {c.evidence.map((e) => <div key={`${e.ref.path}${e.ref.startLine}`} className="mt-1 flex flex-wrap items-center gap-2"><EvidenceRef r={e.ref} /><span className="text-muted">{e.whyItMatters}</span></div>)}
                    <p className="mt-2"><span className="font-medium">How to verify: </span>{c.verifyBy}</p>
                    <p><span className="font-medium">Risks of changing it: </span>{c.risks}</p>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {d.missingEvidence.length > 0 && <Card title="Missing evidence"><ul className="list-disc pl-5 text-muted">{d.missingEvidence.map((m) => <li key={m}>{m}</li>)}</ul></Card>}
          <Card title="Smallest next investigation"><p>{d.nextInvestigation}</p></Card>

          <Card title="Propose a patch">
            <p className="mb-3 text-muted">A patch is only ever a proposal for you to review. RepoPilot does not apply it to anything.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={!ws.ai.configured} title={ws.ai.configured ? undefined : ws.ai.reason} onClick={() => void proposePatch('ai')}><Wrench className="h-4 w-4" aria-hidden /> Generate patch with AI</Button>
              {ws.demo?.referencePatchAvailable && <Button onClick={() => void proposePatch('reference')}>Use the fixture's reference patch (not AI)</Button>}
            </div>
            {!ws.ai.configured && <p className="mt-2 text-sm text-warn">AI patch generation needs GROQ_API_KEY and GROQ_MODEL on the server.</p>}
          </Card>
        </div>
      )}
    </div>
  );
}
