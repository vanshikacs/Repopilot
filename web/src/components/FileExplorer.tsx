import { ChevronDown, ChevronRight, FileCode2, Folder, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useStore } from '../lib/state';
import type { ExplainResponse, FileContent, TreeItem } from '../lib/types';
import { AiNotice, Badge, Button, Card, EmptyState, ErrorState, EvidenceRef, FileLink, Spinner } from './ui';

function TreeView({ items, selected, onSelect }: { items: TreeItem[]; selected: string | null; onSelect: (p: string) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const children = useMemo(() => {
    const m = new Map<string, TreeItem[]>();
    for (const it of items) {
      const parent = it.path.includes('/') ? it.path.slice(0, it.path.lastIndexOf('/')) : '';
      m.set(parent, [...(m.get(parent) ?? []), it]);
    }
    for (const v of m.values()) v.sort((a, b) => (a.type === b.type ? a.path.localeCompare(b.path) : a.type === 'dir' ? -1 : 1));
    return m;
  }, [items]);
  const render = (parent: string, depth: number): React.ReactNode =>
    (children.get(parent) ?? []).map((it) => {
      const name = it.path.slice(it.path.lastIndexOf('/') + 1);
      const pad = { paddingLeft: 8 + depth * 14 };
      if (it.type === 'dir') {
        const isOpen = open[it.path] ?? depth < 1;
        return (
          <li key={it.path}>
            <button type="button" style={pad} aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [it.path]: !isOpen }))} className="flex w-full items-center gap-1 py-1 text-left hover:bg-raised">
              {isOpen ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}<Folder className="h-3.5 w-3.5 text-muted" aria-hidden />{name}
            </button>
            {isOpen && <ul>{render(it.path, depth + 1)}</ul>}
          </li>
        );
      }
      const active = selected === it.path;
      return (
        <li key={it.path}>
          <button type="button" style={pad} aria-current={active ? 'true' : undefined} disabled={!it.analyzed} title={it.analyzed ? undefined : 'Not retrieved (binary, vendored, too large or beyond the file limit)'} onClick={() => onSelect(it.path)} className={`flex w-full items-center gap-1 py-1 pl-5 text-left hover:bg-raised ${active ? 'bg-raised font-semibold' : ''}`}>
            <FileCode2 className="h-3.5 w-3.5 text-muted" aria-hidden />{name}{!it.analyzed && <span className="ml-1 text-xs text-muted">(not retrieved)</span>}
          </button>
        </li>
      );
    });
  return <ul className="text-sm">{render('', 0)}</ul>;
}

export function CodeView({ file, line, endLine }: { file: FileContent; line?: number; endLine?: number }) {
  const hl = useRef<HTMLDivElement | null>(null);
  useEffect(() => { hl.current?.scrollIntoView({ block: 'center' }); }, [file.path, line]);
  const lines = file.content.split('\n');
  return (
    <div className="max-h-[520px] overflow-auto rounded-md border border-line bg-panel font-mono text-xs" tabIndex={0} aria-label={`Source of ${file.path}`}>
      {lines.map((l, i) => {
        const n = i + 1;
        const on = line !== undefined && n >= line && n <= (endLine ?? line);
        return (
          <div key={n} ref={on && n === line ? hl : undefined} className={`flex ${on ? 'bg-raised' : ''}`} aria-current={on ? 'true' : undefined}>
            <span className="w-10 shrink-0 select-none px-2 text-right text-muted">{n}</span>
            <span className="whitespace-pre pr-4">{l || ' '}</span>
          </div>
        );
      })}
    </div>
  );
}

export function FileExplorer() {
  const { analysis, openFile, showFile } = useStore();
  const ws = analysis.data;
  const [tree, setTree] = useState<{ state: 'loading' } | { state: 'ready'; items: TreeItem[]; notes: string[] } | { state: 'error'; e: Error }>({ state: 'loading' });
  const [file, setFile] = useState<{ state: 'idle' | 'loading' } | { state: 'ready'; f: FileContent } | { state: 'error'; e: Error }>({ state: 'idle' });
  const [explain, setExplain] = useState<{ state: 'idle' | 'loading' } | { state: 'ready'; r: ExplainResponse } | { state: 'error'; e: Error }>({ state: 'idle' });
  const path = openFile?.path ?? null;

  useEffect(() => {
    if (!ws) return;
    const c = new AbortController();
    setTree({ state: 'loading' });
    api.files(ws.id, c.signal).then((r) => setTree({ state: 'ready', items: r.tree, notes: r.notes }), (e: Error) => e.name !== 'AbortError' && setTree({ state: 'error', e }));
    return () => c.abort();
  }, [ws?.id]);

  useEffect(() => {
    if (!ws || !path) return setFile({ state: 'idle' });
    const c = new AbortController();
    setFile({ state: 'loading' }); setExplain({ state: 'idle' });
    api.file(ws.id, path, c.signal).then((f) => setFile({ state: 'ready', f }), (e: Error) => e.name !== 'AbortError' && setFile({ state: 'error', e }));
    return () => c.abort();
  }, [ws?.id, path]);

  if (!ws) return null;
  if (tree.state === 'loading') return <Spinner label="Loading files" />;
  if (tree.state === 'error') return <ErrorState error={tree.e} title="Could not load the file list" />;

  async function runExplain() {
    if (!ws || !path) return;
    setExplain({ state: 'loading' });
    try { setExplain({ state: 'ready', r: await api.explain(ws.id, path) }); } catch (e) { setExplain({ state: 'error', e: e as Error }); }
  }

  const r = explain.state === 'ready' ? explain.r : null;
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <Card title="Files" className="max-h-[640px] overflow-auto">
        <div className="-m-4"><TreeView items={tree.items} selected={path} onSelect={(p) => showFile(p)} /></div>
        {tree.notes.map((n) => <p key={n} className="mt-4 text-xs text-muted">{n}</p>)}
      </Card>
      <div className="min-w-0 space-y-4">
        {!path && <EmptyState title="Pick a file">Choose a file from the tree, the repository map or any citation to read it and get an explanation grounded in its real contents.</EmptyState>}
        {file.state === 'loading' && <Spinner label="Opening file" />}
        {file.state === 'error' && <ErrorState error={file.e} title="Could not open this file" />}
        {file.state === 'ready' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2"><code className="font-semibold">{file.f.path}</code><Badge>{file.f.kind}</Badge><Badge>{file.f.language}</Badge><span className="text-muted">{file.f.lineCount} lines</span></div>
              <Button variant="primary" onClick={() => void runExplain()} disabled={explain.state === 'loading'}><Sparkles className="h-4 w-4" aria-hidden /> Explain this file</Button>
            </div>
            <CodeView file={file.f} line={openFile?.line} endLine={openFile?.endLine} />
            {explain.state === 'loading' && <Spinner label="Analysing this file" />}
            {explain.state === 'error' && <ErrorState error={explain.e} title="Could not explain this file" />}
            {r && (
              <Card title="About this file">
                <div className="space-y-3">
                  <AiNotice status={r.ai} />
                  {r.explanation && (
                    <div className="space-y-2">
                      <p><span className="font-medium">Responsibility. </span>{r.explanation.responsibility}</p>
                      <p>{r.explanation.explanation}</p>
                      {r.explanation.inputsOutputs && <p><span className="font-medium">Inputs and outputs. </span>{r.explanation.inputsOutputs}</p>}
                      {r.explanation.relationships && <p><span className="font-medium">Relationship to the project. </span>{r.explanation.relationships}</p>}
                      {r.explanation.keyParts.length > 0 && <ul className="list-disc pl-5">{r.explanation.keyParts.map((k) => <li key={k.name}><code>{k.name}</code>{k.line ? ` (line ${k.line})` : ''} — {k.description}</li>)}</ul>}
                      <div className="flex flex-wrap gap-2">{r.explanation.refs.map((x) => <EvidenceRef key={`${x.path}${x.startLine}`} r={x} />)}</div>
                      {r.explanation.limitations.length > 0 && <ul className="list-disc pl-5 text-muted">{r.explanation.limitations.map((l) => <li key={l}>{l}</li>)}</ul>}
                    </div>
                  )}
                  <div className="grid gap-3 border-t border-line pt-3 md:grid-cols-2">
                    <div><p className="font-medium">Symbols (extracted from code)</p>{r.facts.symbols.length ? <ul className="font-mono text-xs">{r.facts.symbols.slice(0, 20).map((s) => <li key={`${s.name}${s.line}`}>{s.name} <span className="text-muted">line {s.line}</span></li>)}</ul> : <p className="text-muted">None found.</p>}</div>
                    <div className="space-y-2">
                      <div><p className="font-medium">Imports</p>{r.facts.importsSupported ? (r.facts.imports.length ? <ul className="font-mono text-xs">{r.facts.imports.map((i) => <li key={i.specifier}>{i.specifier} <span className="text-muted">({i.status})</span></li>)}</ul> : <p className="text-muted">None.</p>) : <p className="text-muted">Import extraction is not supported for this language.</p>}</div>
                      {r.facts.importedBy.length > 0 && <div><p className="font-medium">Imported by</p><div className="flex flex-wrap gap-1">{r.facts.importedBy.map((p) => <FileLink key={p} path={p} />)}</div></div>}
                      {r.facts.relatedTests.length > 0 && <div><p className="font-medium">Potentially related tests (heuristic)</p><div className="flex flex-wrap gap-1">{r.facts.relatedTests.map((p) => <FileLink key={p} path={p} />)}</div></div>}
                    </div>
                  </div>
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  );
}
