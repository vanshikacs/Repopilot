import { MessageSquare, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useStore } from '../lib/state';
import type { ChatItem } from '../lib/state';
import { AiNotice, BasisBadge, Button, Card, EmptyState, ErrorState, EvidenceRef, FileLink, Spinner } from './ui';

const EXAMPLES = ['Where does the application start?', 'Which file saves data to storage?', 'How do the main files depend on each other?', 'What should I understand before editing the entry point?'];

function Answer({ item }: { item: ChatItem }) {
  const r = item.response;
  return (
    <div className="space-y-3">
      <p className="rounded-md bg-raised px-3 py-2"><span className="sr-only">You asked: </span>{item.question}</p>
      {item.state === 'loading' && <Spinner label="Retrieving evidence and answering" />}
      {item.state === 'error' && item.error && <ErrorState error={item.error} title="Could not answer" />}
      {r && (
        <div className="space-y-3">
          <AiNotice status={r.ai} />
          {r.answer && (
            <Card>
              <div className="mb-2 flex flex-wrap items-center gap-2"><BasisBadge basis={r.answer.basis} />{r.answer.insufficientEvidence && <span className="text-sm font-medium text-warn">Evidence insufficient</span>}</div>
              <p className="whitespace-pre-wrap">{r.answer.answer}</p>
              {r.answer.references.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2"><span className="text-sm font-medium">Sources:</span>{r.answer.references.map((x) => <EvidenceRef key={`${x.path}${x.startLine}`} r={x} />)}</div>}
              {r.answer.suggestedNext.length > 0 && <div className="mt-3"><p className="text-sm font-medium">Suggested next steps</p><ul className="list-disc pl-5 text-muted">{r.answer.suggestedNext.map((s) => <li key={s}>{s}</li>)}</ul></div>}
            </Card>
          )}
          {r.retrieved.length > 0 && (
            <details className="rounded-md border border-line">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Evidence retrieved ({r.retrieved.length} region{r.retrieved.length === 1 ? '' : 's'}){!r.answer ? ' — shown without an AI answer' : ''}</summary>
              <ul className="divide-y divide-line">
                {r.retrieved.map((h) => (
                  <li key={`${h.path}${h.startLine}`} className="space-y-1 p-3">
                    <div className="flex flex-wrap items-center gap-2"><FileLink path={h.path} line={h.startLine} endLine={h.endLine} /><span className="text-xs text-muted">{h.reasons.join(' · ')}</span></div>
                    <pre className="max-h-40 overflow-auto rounded bg-raised p-2 text-xs">{h.excerpt}</pre>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

export function AskRepo() {
  const { chat, ask } = useStore();
  const [q, setQ] = useState('');
  const busy = chat.some((c) => c.state === 'loading');
  function submit(e: FormEvent) {
    e.preventDefault();
    const text = q.trim();
    if (text.length < 3 || busy) return;
    setQ('');
    void ask(text);
  }
  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="ask" className="sr-only">Ask a question about this repository</label>
        <input id="ask" value={q} onChange={(e) => setQ(e.target.value)} maxLength={1000} placeholder="Ask about this repository, e.g. “Where does the application start?”" className="min-w-0 flex-1 rounded-md border border-line bg-panel px-3 py-2" />
        <Button type="submit" variant="primary" disabled={busy || q.trim().length < 3}><Send className="h-4 w-4" aria-hidden /> Ask</Button>
      </form>
      {chat.length === 0 && (
        <EmptyState icon={<MessageSquare className="h-6 w-6" aria-hidden />} title="Ask the repo anything">
          Answers are built from the files RepoPilot retrieved and cite them. Try one of these:
          <div className="mt-3 flex flex-wrap justify-center gap-2">{EXAMPLES.map((e) => <Button key={e} onClick={() => void ask(e)} disabled={busy}>{e}</Button>)}</div>
        </EmptyState>
      )}
      <div className="space-y-6" aria-live="polite">{[...chat].reverse().map((c) => <Answer key={c.id} item={c} />)}</div>
    </div>
  );
}
