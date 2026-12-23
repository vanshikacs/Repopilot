import { FlaskConical, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { useStore } from '../lib/state';
import type { EvalReport } from '../lib/types';
import { Badge, Button, Card, ErrorState, Spinner } from './ui';

export function DemoPanel() {
  const { analysis, analyze, setTab, form, diagnosis, patch, verification, draft, proposePatch, runDiagnosis, runVerification, makeDraft } = useStore();
  const [ev, setEv] = useState<{ state: 'idle' | 'loading' } | { state: 'ready'; r: EvalReport } | { state: 'error'; e: Error }>({ state: 'idle' });
  const ws = analysis.data;
  if (!ws?.demo) return null;

  const acts: Array<{ n: number; title: string; blurb: string; done: boolean; action: () => void; label: string }> = [
    { n: 1, title: 'The problem', blurb: 'An unfamiliar codebase: where would you even start?', done: true, label: 'Browse the files', action: () => setTab('files') },
    { n: 2, title: 'The understanding', blurb: 'Overview, guided path and a map of real import relationships.', done: true, label: 'Open the map', action: () => setTab('map') },
    { n: 3, title: 'The diagnosis', blurb: 'Submit the bug. The unpatched tests are run for real, evidence is retrieved.', done: diagnosis.status === 'ready', label: diagnosis.status === 'ready' ? 'View diagnosis' : 'Run diagnosis', action: () => { setTab('diagnose'); if (diagnosis.status !== 'ready' && form.description.trim().length >= 10) void runDiagnosis(); } },
    { n: 4, title: 'The action', blurb: 'A minimal, reviewable patch. Not applied to anything.', done: patch.status === 'ready', label: patch.status === 'ready' ? 'View patch' : 'Propose reference patch', action: () => { if (patch.status !== 'ready') void proposePatch('reference'); else setTab('patch'); } },
    { n: 5, title: 'The proof', blurb: 'Real before/after test results and the limits of what they show.', done: verification.status === 'ready', label: verification.status === 'ready' ? 'View verification' : 'Verify the patch', action: () => { setTab('verify'); if (verification.status !== 'ready' && patch.data) void runVerification(true); } },
    { n: 6, title: 'The contribution', blurb: 'A PR draft that reports exactly what ran.', done: draft.status === 'ready', label: draft.status === 'ready' ? 'View draft' : 'Prepare PR draft', action: () => { setTab('contribute'); if (draft.status !== 'ready') void makeDraft('pull_request', false); } }
  ];

  async function runEval() {
    setEv({ state: 'loading' });
    try { setEv({ state: 'ready', r: await api.evaluation() }); } catch (e) { setEv({ state: 'error', e: e as Error }); }
  }

  return (
    <div className="space-y-4">
      <Card title={<span className="flex items-center gap-2"><FlaskConical className="h-4 w-4" aria-hidden /> Demo walkthrough — bundled fixture</span>} actions={<Button onClick={() => void analyze({ demo: true })}><RotateCcw className="h-4 w-4" aria-hidden /> Reset demo</Button>}>
        <p className="text-muted">Everything below uses real code and real test runs on a local fixture. Steps that need patches or diagnoses before them are prepared in order. The AI-written parts appear only when an AI provider is configured; the test results never depend on it.</p>
        <ol className="mt-3 space-y-2">
          {acts.map((a) => (
            <li key={a.n} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line p-3">
              <div><p className="font-medium">Act {a.n} — {a.title} {a.done && a.n > 2 && <Badge tone="ok">done</Badge>}</p><p className="text-muted">{a.blurb}</p></div>
              <Button variant={a.done && a.n > 2 ? 'secondary' : 'primary'} onClick={a.action}>{a.label}</Button>
            </li>
          ))}
        </ol>
      </Card>

      <Card title="Evaluation set (measured, fixture only)" actions={<Button onClick={() => void runEval()} disabled={ev.state === 'loading'}>Run evaluation</Button>}>
        <p className="text-muted">A fixed set of checks run against the bundled fixture: retrieval of known files, citation validation, patch validation and a real before/after test run.</p>
        {ev.state === 'loading' && <div className="mt-3"><Spinner label="Running the evaluation (includes real test runs)" /></div>}
        {ev.state === 'error' && <div className="mt-3"><ErrorState error={ev.e} title="Evaluation failed to run" /></div>}
        {ev.state === 'ready' && (
          <div className="mt-3 space-y-3">
            <p className="font-medium" aria-live="polite">{ev.r.summary.pass} passed · {ev.r.summary.fail} failed · {ev.r.summary.skipped} skipped (of {ev.r.summary.total})</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-muted"><tr><th className="py-1 pr-3">Result</th><th className="pr-3">ID</th><th className="pr-3">Check</th><th className="pr-3">Observed</th><th>ms</th></tr></thead>
                <tbody>{ev.r.cases.map((c) => (
                  <tr key={c.id} className="border-t border-line align-top">
                    <td className="py-1 pr-3"><Badge tone={c.status === 'pass' ? 'ok' : c.status === 'fail' ? 'bad' : 'neutral'}>{c.status === 'pass' ? '✓ pass' : c.status === 'fail' ? '✗ fail' : '– skipped'}</Badge></td>
                    <td className="pr-3 font-mono">{c.id}</td><td className="pr-3">{c.description}</td><td className="pr-3 text-muted">{c.observed}</td><td>{c.durationMs}</td>
                  </tr>))}</tbody>
              </table>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted">{ev.r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        )}
      </Card>
    </div>
  );
}
