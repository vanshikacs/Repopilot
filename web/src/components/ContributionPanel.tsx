import { Check as CheckIcon, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { copyText } from '../lib/format';
import { useStore } from '../lib/state';
import { Badge, Button, Card, EmptyState, ErrorState, Spinner } from './ui';

export function ContributionPanel() {
  const { analysis, draft, makeDraft, patch, verification } = useStore();
  const ws = analysis.data;
  const [polish, setPolish] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  const [kind, setKind] = useState<'issue' | 'pull_request'>('pull_request');

  useEffect(() => { if (draft.data) { setTitle(draft.data.title); setBody(draft.data.body); setCopied(null); } }, [draft.data]);
  if (!ws) return null;

  async function copy() {
    setCopied((await copyText(`${title}\n\n${body}`)) ? 'ok' : 'fail');
  }
  const d = draft.data;
  return (
    <div className="space-y-4">
      <Card title="Prepare a draft">
        <p className="text-muted">Drafts are for you to edit and copy. RepoPilot never publishes issues or pull requests and never pushes code. The “Testing performed” text always comes from the recorded verification result, not from AI.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={draft.status === 'loading'} onClick={() => { setKind('pull_request'); void makeDraft('pull_request', polish); }}>Pull request draft</Button>
          <Button disabled={draft.status === 'loading'} onClick={() => { setKind('issue'); void makeDraft('issue', polish); }}>Issue draft</Button>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={polish} disabled={!ws.ai.configured} onChange={(e) => setPolish(e.target.checked)} /> Improve wording with AI{!ws.ai.configured ? ' (AI not configured)' : ''}</label>
        </div>
        <p className="mt-2 text-xs text-muted">Current verification: {verification.data ? verification.data.summary : patch.data ? 'not verified — the draft will say so' : 'no patch proposed'}.</p>
      </Card>

      {draft.status === 'loading' && <Spinner label="Preparing the draft" />}
      {draft.status === 'error' && draft.error && <ErrorState error={draft.error} title="Could not prepare the draft" onRetry={() => void makeDraft(kind, polish)} />}
      {draft.status === 'idle' && <EmptyState title="No draft yet">Choose a pull request or issue draft above.</EmptyState>}

      {d && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2"><Badge tone="ok">Draft ready</Badge><Badge>{d.kind === 'issue' ? 'Issue' : 'Pull request'}</Badge><Badge tone={d.verificationLabel.startsWith('Tests passed') ? 'ok' : 'warn'}>Verification: {d.verificationLabel}</Badge>{d.aiPolished && <Badge tone="accent">AI-worded title and summary</Badge>}</div>
          {d.warnings.map((w) => <p key={w} role="status" className="rounded-md border border-warn px-3 py-2 text-sm">⚠ {w}</p>)}
          <div><label htmlFor="d-title" className="font-medium">Title</label><input id="d-title" value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-md border border-line bg-panel px-3 py-2" /></div>
          <div><label htmlFor="d-body" className="font-medium">Body (Markdown)</label><textarea id="d-body" value={body} onChange={(e) => setBody(e.target.value)} rows={22} className="mt-1 w-full rounded-md border border-line bg-panel px-3 py-2 font-mono text-xs" /></div>
          <div className="flex items-center gap-3">
            <Button variant="primary" onClick={() => void copy()}>{copied === 'ok' ? <CheckIcon className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} Copy title and body</Button>
            <span role="status" aria-live="polite" className="text-sm">{copied === 'ok' && 'Copied to clipboard.'}{copied === 'fail' && 'Copy was blocked by the browser. Select the text and copy it manually.'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
