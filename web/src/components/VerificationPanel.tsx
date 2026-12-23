import { ShieldCheck } from 'lucide-react';
import { useStore } from '../lib/state';
import { Badge, Button, Card, Check, EmptyState, ErrorState, Spinner, StatusBadge } from './ui';
import { RunSummary } from './Diagnose';

export function VerificationPanel() {
  const { patch, verification, runVerification, setTab } = useStore();
  const v = verification.data;
  if (!patch.data) return <EmptyState title="Nothing to verify" action={<Button onClick={() => setTab('diagnose')}>Go to Diagnose</Button>}>Propose a patch first.</EmptyState>;
  return (
    <div className="space-y-4">
      <Card title="Verify the proposed patch">
        <p className="text-muted">Static checks always run. Tests are executed only when RepoPilot can do so safely: the bundled fixture, byte-identical to first-party code. Anything else (live repositories, AI-modified code) is never run on this server.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" disabled={verification.status === 'loading'} onClick={() => void runVerification(true)}><ShieldCheck className="h-4 w-4" aria-hidden /> Verify (run tests when permitted)</Button>
          <Button disabled={verification.status === 'loading'} onClick={() => void runVerification(false)}>Static checks only</Button>
        </div>
      </Card>

      {verification.status === 'loading' && <Spinner label="Verifying" />}
      {verification.status === 'error' && verification.error && <ErrorState error={verification.error} title="Verification failed to run" onRetry={() => void runVerification(true)} />}
      {verification.status === 'idle' && <EmptyState title="Not checked">Run verification to see exactly which checks were performed.</EmptyState>}

      {v && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2"><StatusBadge status={v.status} /><span>{v.summary}</span></div>
          {v.status === 'tests_passed' && <p className="text-sm text-muted">Passing tests are evidence about the tests that exist. They do not prove the fix is complete or correct.</p>}

          <Card title="Static checks (no code was executed for these)"><ul className="space-y-1">{v.staticChecks.map((c) => <Check key={c.id} status={c.status}><span className="font-medium">{c.label}.</span> <span className="text-muted">{c.detail}</span></Check>)}</ul></Card>

          <Card title="Test execution" actions={<Badge tone={v.execution.available ? 'ok' : 'warn'}>{v.execution.available ? 'Executed' : 'Not executed'}</Badge>}>
            {v.execution.available && v.execution.baseline && v.execution.patched ? (
              <div className="space-y-3">
                <p className="text-sm text-muted">Real run of <code>{v.execution.baseline.command.split('  (')[0]}</code> in a throwaway temp directory. Trust basis: {v.execution.trust}.</p>
                <RunSummary run={v.execution.baseline} title="Before the patch" />
                <RunSummary run={v.execution.patched} title="After the patch" />
                {v.execution.fixDemonstrated && <p className="font-medium text-ok">✓ The bundled suite went from failing to passing.</p>}
              </div>
            ) : <p><span className="font-medium">Tests were not run.</span> {v.execution.reason ?? 'Execution was unavailable.'}</p>}
          </Card>

          <Card title="Test plan to run yourself">
            {v.testPlan.commands.length ? <ul className="space-y-1">{v.testPlan.commands.map((c) => <li key={c}><code className="rounded bg-raised px-1">{c}</code></li>)}</ul> : <p className="text-muted">No standard test command was detected.</p>}
            {v.testPlan.relatedTests.length > 0 && <p className="mt-2 text-sm text-muted">Potentially related tests (heuristic): {v.testPlan.relatedTests.join(', ')}</p>}
            {v.testPlan.notes.map((n) => <p key={n} className="mt-1 text-xs text-muted">{n}</p>)}
          </Card>

          <Card title="Limitations of this verification"><ul className="list-disc space-y-1 pl-5 text-muted">{v.limitations.map((l) => <li key={l}>{l}</li>)}</ul></Card>
          <div className="flex justify-end"><Button variant="primary" onClick={() => setTab('contribute')}>Prepare a contribution</Button></div>
        </div>
      )}
    </div>
  );
}
