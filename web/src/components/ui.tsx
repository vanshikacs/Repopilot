import { AlertTriangle, CheckCircle2, CircleDashed, FileCode2, Info, Loader2, MinusCircle, ShieldAlert, XCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ApiError } from '../lib/api';
import { BASIS_LABEL, STATUS_LABEL, refLabel } from '../lib/format';
import { useStore } from '../lib/state';
import type { AiStatus, Basis, Ref, VerificationStatus } from '../lib/types';

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-muted">
      <Loader2 className="spin h-4 w-4" aria-hidden /> {label}…
    </span>
  );
}

export function Button({ variant = 'secondary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' }) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium border transition-colors';
  const styles = {
    primary: 'bg-accent text-accent-ink border-accent hover:opacity-90',
    secondary: 'bg-raised text-ink border-line hover:border-accent',
    ghost: 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-raised'
  }[variant];
  return <button type="button" {...p} className={`${base} ${styles} ${className}`} />;
}

export function Card({ title, children, actions, className = '' }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-line bg-panel ${className}`}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <h3 className="text-sm font-semibold">{title}</h3>
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Badge({ tone = 'neutral', icon, children }: { tone?: 'neutral' | 'ok' | 'warn' | 'bad' | 'accent'; icon?: ReactNode; children: ReactNode }) {
  const tones = { neutral: 'text-muted border-line', ok: 'text-ok border-ok', warn: 'text-warn border-warn', bad: 'text-bad border-bad', accent: 'text-accent border-accent' }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${tones}`}>{icon}{children}</span>;
}

export function BasisBadge({ basis }: { basis: Basis }) {
  const m = { confirmed: ['ok', <CheckCircle2 key="i" className="h-3 w-3" aria-hidden />], inferred: ['accent', <Info key="i" className="h-3 w-3" aria-hidden />], unverified: ['warn', <AlertTriangle key="i" className="h-3 w-3" aria-hidden />] } as const;
  const [tone, icon] = m[basis];
  return <Badge tone={tone} icon={icon}>{BASIS_LABEL[basis]}</Badge>;
}

export function StatusBadge({ status }: { status: VerificationStatus }) {
  const tone = status === 'tests_passed' ? 'ok' : status === 'tests_failed' || status === 'static_failed' ? 'bad' : status === 'static_passed' || status === 'incomplete' ? 'warn' : 'neutral';
  const icon = tone === 'ok' ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : tone === 'bad' ? <XCircle className="h-3.5 w-3.5" aria-hidden /> : tone === 'warn' ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> : <CircleDashed className="h-3.5 w-3.5" aria-hidden />;
  return <Badge tone={tone} icon={icon}>{STATUS_LABEL[status]}</Badge>;
}

export function ErrorState({ error, title = 'Something went wrong', onRetry }: { error: ApiError | Error; title?: string; onRetry?: () => void }) {
  const e = error instanceof ApiError ? error : undefined;
  return (
    <div role="alert" className="rounded-lg border border-bad bg-panel p-4">
      <div className="flex items-start gap-3">
        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-bad" aria-hidden />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold">{title}</p>
          <p>{error.message}</p>
          {e?.hint && <p className="text-muted">Next step: {e.hint}</p>}
          {e?.code === 'PATCH_INVALID' && Array.isArray((e.details as { problems?: string[] })?.problems) && (
            <ul className="list-disc pl-5 text-muted">{(e.details as { problems: string[] }).problems.map((p) => <li key={p}>{p}</li>)}</ul>
          )}
          {e && <p className="font-mono text-xs text-muted">{e.code}{e.requestId ? ` · request ${e.requestId}` : ''}</p>}
          {onRetry && <Button className="mt-2" onClick={onRetry}>Try again</Button>}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line p-8 text-center">
      <div className="mx-auto mb-2 flex w-fit text-muted">{icon ?? <FileCode2 className="h-6 w-6" aria-hidden />}</div>
      <p className="font-semibold">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-muted">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Honest status line for AI-dependent sections. */
export function AiNotice({ status }: { status: AiStatus | { state: string; message?: string } | undefined }) {
  if (!status || status.state === 'used') return null;
  const message = 'message' in status ? status.message : '';
  const label = { not_configured: 'AI not configured', unavailable: 'AI unavailable', invalid_output: 'AI output rejected', not_called: 'AI not called' }[status.state as string] ?? status.state;
  return (
    <div role="status" className="flex items-start gap-2 rounded-md border border-warn bg-raised px-3 py-2 text-sm">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
      <p><span className="font-semibold">{label}.</span> {message}</p>
    </div>
  );
}

/** A clickable file reference. Unverified references are shown, but clearly marked and never presented as evidence. */
export function EvidenceRef({ r }: { r: Ref }) {
  const { showFile } = useStore();
  if (!r.verified) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-warn px-1.5 py-0.5 font-mono text-xs text-warn" title="This citation did not match the analysed files, so it is not treated as evidence.">
        <AlertTriangle className="h-3 w-3" aria-hidden /> {refLabel(r)} <span className="font-sans">(unverified)</span>
      </span>
    );
  }
  return (
    <button type="button" onClick={() => showFile(r.path, r.startLine, r.endLine)} className="inline-flex items-center gap-1 rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-xs hover:border-accent" title="Open this file">
      <CheckCircle2 className="h-3 w-3 text-ok" aria-hidden /> {refLabel(r)}
      <span className="sr-only">(verified)</span>
    </button>
  );
}

export function FileLink({ path, line, endLine }: { path: string; line?: number; endLine?: number }) {
  const { showFile } = useStore();
  return (
    <button type="button" onClick={() => showFile(path, line, endLine)} className="rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-xs hover:border-accent">
      {refLabel({ path, startLine: line, endLine })}
    </button>
  );
}

export function Check({ status, children }: { status: 'pass' | 'fail' | 'skip'; children: ReactNode }) {
  const icon = status === 'pass' ? <CheckCircle2 className="h-4 w-4 text-ok" aria-hidden /> : status === 'fail' ? <XCircle className="h-4 w-4 text-bad" aria-hidden /> : <MinusCircle className="h-4 w-4 text-muted" aria-hidden />;
  const word = { pass: 'Passed', fail: 'Failed', skip: 'Not applicable' }[status];
  return <li className="flex gap-2">{icon}<span><span className="sr-only">{word}: </span>{children}</span></li>;
}
