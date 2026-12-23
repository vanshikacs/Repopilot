import { ArrowRight, CheckSquare, Square } from 'lucide-react';
import { useStore } from '../lib/state';
import { BasisBadge, Card, EmptyState, FileLink } from './ui';

export function StartHere() {
  const { analysis, guideDone, toggleGuide } = useStore();
  const ws = analysis.data;
  if (!ws) return null;
  if (ws.guide.length === 0) return <EmptyState title="No guided path available">There was not enough information in the retrieved files to build an exploration path.</EmptyState>;
  const done = ws.guide.filter((s) => guideDone[s.id]).length;
  return (
    <div className="space-y-4">
      <p className="text-muted" aria-live="polite">{done} of {ws.guide.length} steps marked complete. Steps are generated from this repository's own files; completion is tracked in your browser session only.</p>
      <ol className="space-y-3">
        {ws.guide.map((s, i) => (
          <li key={s.id}>
            <Card
              title={<span>{i + 1}. {s.title}</span>}
              actions={<button type="button" onClick={() => toggleGuide(s.id)} aria-pressed={!!guideDone[s.id]} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">{guideDone[s.id] ? <CheckSquare className="h-4 w-4 text-ok" aria-hidden /> : <Square className="h-4 w-4" aria-hidden />}{guideDone[s.id] ? 'Completed' : 'Mark complete'}</button>}
            >
              <p><span className="font-medium">Why it matters. </span>{s.why}</p>
              <p className="mt-2 text-muted">{s.explanation}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-sm font-medium">Files:</span>{s.files.map((f) => <FileLink key={`${f.path}${f.startLine}`} path={f.path} line={f.startLine} endLine={f.endLine} />)}<BasisBadge basis={s.basis} /></div>
              {s.lookFor.length > 0 && <div className="mt-2"><p className="text-sm font-medium">What to look for</p><ul className="list-disc pl-5 text-muted">{s.lookFor.map((l) => <li key={l}>{l}</li>)}</ul></div>}
              {s.nextStepId && <p className="mt-2 flex items-center gap-1 text-sm text-muted"><ArrowRight className="h-4 w-4" aria-hidden /> Next: {ws.guide.find((x) => x.id === s.nextStepId)?.title}</p>}
            </Card>
          </li>
        ))}
      </ol>
    </div>
  );
}
