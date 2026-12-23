import { Background, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { FileCode2, Folder, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { useStore } from '../lib/state';
import type { Graph, GraphNode } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Spinner } from './ui';

const X_STEP = 270;
const Y_STEP = 62;

interface RepoNodeData extends Record<string, unknown> { label: string; kind: 'directory' | 'file'; dim: boolean; selected: boolean; unanalyzed: boolean }

/** Containment connects left→right like a tree. Import edges use separate handles on the right so they loop beside the tree instead of overlapping nodes. */
function RepoNode({ data }: NodeProps<Node<RepoNodeData>>) {
  const hidden = { opacity: 0, width: 6, height: 6 };
  return (
    <div
      style={{
        width: 200, fontSize: 12, fontFamily: 'var(--font-mono)', background: data.kind === 'directory' ? 'var(--raised)' : 'var(--panel)', color: data.unanalyzed ? 'var(--muted)' : 'var(--ink)',
        opacity: data.dim ? 0.25 : 1, padding: '6px 10px', borderRadius: data.kind === 'directory' ? 4 : 8,
        border: `${data.selected ? 2 : 1}px ${data.kind === 'directory' ? 'dashed' : 'solid'} ${data.selected ? 'var(--accent)' : 'var(--line)'}`
      }}
    >
      <Handle id="in" type="target" position={Position.Left} style={hidden} isConnectable={false} />
      <Handle id="c-out" type="source" position={Position.Right} style={{ ...hidden, top: '50%' }} isConnectable={false} />
      <Handle id="imp-out" type="source" position={Position.Right} style={{ ...hidden, top: '22%' }} isConnectable={false} />
      <Handle id="imp-in" type="target" position={Position.Right} style={{ ...hidden, top: '78%' }} isConnectable={false} />
      {data.kind === 'directory' ? '📁 ' : ''}{data.label}{data.unanalyzed ? ' (not retrieved)' : ''}
    </div>
  );
}
const nodeTypes = { repo: RepoNode };

/** Deterministic tree layout: depth → column, depth-first order → row. */
export function layout(graph: Graph): Map<string, { x: number; y: number }> {
  const byParent = new Map<string, GraphNode[]>();
  const parentOf = new Map<string, string>();
  for (const e of graph.edges) if (e.type === 'contains') parentOf.set(e.target, e.source);
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const n of graph.nodes) {
    const p = parentOf.get(n.id) ?? '';
    byParent.set(p, [...(byParent.get(p) ?? []), n]);
  }
  const pos = new Map<string, { x: number; y: number }>();
  let row = 0;
  const walk = (id: string, depth: number) => {
    pos.set(id, { x: depth * X_STEP, y: row++ * Y_STEP });
    const kids = (byParent.get(id) ?? []).slice().sort((a, b) => (a.type === b.type ? a.label.localeCompare(b.label) : a.type === 'directory' ? -1 : 1));
    for (const k of kids) if (nodeById.has(k.id)) walk(k.id, depth + 1);
  };
  for (const root of (byParent.get('') ?? []).sort((a, b) => a.label.localeCompare(b.label))) walk(root.id, 0);
  for (const n of graph.nodes) if (!pos.has(n.id)) pos.set(n.id, { x: 0, y: row++ * Y_STEP });
  return pos;
}

export function RepositoryGraph() {
  const { analysis, showFile } = useStore();
  const ws = analysis.data;
  const [graph, setGraph] = useState<{ state: 'loading' } | { state: 'ready'; g: Graph } | { state: 'error'; e: Error }>({ state: 'loading' });
  const [query, setQuery] = useState('');
  const [showContains, setShowContains] = useState(true);
  const [showImports, setShowImports] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    if (!ws) return;
    const ctrl = new AbortController();
    setGraph({ state: 'loading' }); setSelected(null);
    api.graph(ws.id, ctrl.signal).then((g) => setGraph({ state: 'ready', g }), (e: Error) => e.name !== 'AbortError' && setGraph({ state: 'error', e }));
    return () => ctrl.abort();
  }, [ws?.id]);

  useEffect(() => { setDark(document.documentElement.dataset.theme === 'dark'); }, []);

  const g = graph.state === 'ready' ? graph.g : null;
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q && g ? new Set(g.nodes.filter((n) => n.path.toLowerCase().includes(q)).map((n) => n.id)) : null;
  }, [query, g]);

  const { nodes, edges } = useMemo(() => {
    if (!g) return { nodes: [] as Node[], edges: [] as Edge[] };
    const pos = layout(g);
    const nodes: Node<RepoNodeData>[] = g.nodes.map((n) => ({
      id: n.id, type: 'repo', position: pos.get(n.id) ?? { x: 0, y: 0 }, ariaLabel: `${n.type === 'directory' ? 'Directory' : 'File'} ${n.path}`,
      data: { label: n.label, kind: n.type, dim: Boolean(matches && !matches.has(n.id)), selected: selected === n.id, unanalyzed: n.type === 'file' && !n.analyzed }
    }));
    const touches = (e: { source: string; target: string }) => selected !== null && (e.source === selected || e.target === selected);
    const edges: Edge[] = g.edges
      .filter((e) => (e.type === 'contains' ? showContains : showImports))
      .map((e): Edge => e.type === 'contains'
        ? { id: e.id, source: e.source, target: e.target, sourceHandle: 'c-out', targetHandle: 'in', type: 'smoothstep', focusable: false, style: { stroke: 'var(--line)', strokeWidth: 1.2 } }
        : {
            id: e.id, source: e.source, target: e.target, sourceHandle: 'imp-out', targetHandle: 'imp-in', type: 'smoothstep', pathOptions: { offset: 28, borderRadius: 10 },
            animated: touches(e), ariaLabel: `${e.source} imports ${e.target}`,
            style: { stroke: 'var(--accent)', strokeWidth: touches(e) ? 2.4 : 1.4, strokeDasharray: '6 3', opacity: selected === null || touches(e) ? 1 : 0.35 },
            markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--accent)' }
          } as Edge); // pathOptions belongs to the smoothstep edge type, which the generic Edge type does not list
    return { nodes, edges };
  }, [g, matches, selected, showContains, showImports]);

  if (!ws) return null;
  if (graph.state === 'loading') return <Spinner label="Building the repository map" />;
  if (graph.state === 'error') return <ErrorState error={graph.e as ApiError} title="Could not build the map" />;
  if (!g || g.nodes.filter((n) => n.type === 'file' && n.analyzed).length === 0) return <EmptyState title="Not enough source information for a map">No analysable source files were retrieved, so there is nothing reliable to draw.</EmptyState>;

  const sel: GraphNode | undefined = g.nodes.find((n) => n.id === selected);
  const importsOut = sel ? g.edges.filter((e) => e.type === 'imports' && e.source === sel.id).map((e) => e.target) : [];
  const importsIn = sel ? g.edges.filter((e) => e.type === 'imports' && e.target === sel.id).map((e) => e.source) : [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative">
          <span className="sr-only">Filter files</span>
          <Search className="pointer-events-none absolute left-2 top-2 h-4 w-4 text-muted" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by path" className="rounded-md border border-line bg-panel py-1.5 pl-8 pr-2 text-sm" />
        </label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={showContains} onChange={(e) => setShowContains(e.target.checked)} /> Folder containment</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={showImports} onChange={(e) => setShowImports(e.target.checked)} /> Imports</label>
        <span className="flex items-center gap-3 text-xs text-muted" aria-label="Legend">
          <span><svg width="28" height="8" aria-hidden className="inline"><line x1="0" y1="4" x2="28" y2="4" stroke="var(--line)" strokeWidth="2" /></svg> contains (folder tree)</span>
          <span><svg width="28" height="8" aria-hidden className="inline"><line x1="0" y1="4" x2="28" y2="4" stroke="var(--accent)" strokeWidth="2" strokeDasharray="6 3" /></svg> imports (static analysis)</span>
        </span>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
        <div className={`h-[560px] overflow-hidden rounded-lg border border-line ${dark ? 'rf-dark' : ''}`} role="application" aria-label="Repository map. Use Tab to move between nodes and Enter to select.">
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView minZoom={0.2} onNodeClick={(_, n) => setSelected(n.id)} nodesDraggable={false} nodesConnectable={false} colorMode={dark ? 'dark' : 'light'}>
            <Background /><Controls showInteractive={false} />
          </ReactFlow>
        </div>
        <aside aria-live="polite">
          <Card title="Details">
            {!sel ? <p className="text-muted">Select a node to see what it is and how it connects.</p> : (
              <div className="space-y-2">
                <p className="flex items-center gap-2 font-mono text-xs">{sel.type === 'directory' ? <Folder className="h-4 w-4" aria-hidden /> : <FileCode2 className="h-4 w-4" aria-hidden />}{sel.path}</p>
                <div className="flex flex-wrap gap-1">{sel.kind && <Badge>{sel.kind}</Badge>}{sel.language && <Badge>{sel.language}</Badge>}{sel.type === 'file' && !sel.analyzed && <Badge tone="warn">not retrieved</Badge>}</div>
                {sel.type === 'file' && sel.analyzed && <Button variant="primary" onClick={() => showFile(sel.path)}>Open file and explanation</Button>}
                {importsOut.length > 0 && <div><p className="font-medium">Imports ({importsOut.length})</p><ul className="font-mono text-xs text-muted">{importsOut.map((p) => <li key={p}>{p}</li>)}</ul></div>}
                {importsIn.length > 0 && <div><p className="font-medium">Imported by ({importsIn.length})</p><ul className="font-mono text-xs text-muted">{importsIn.map((p) => <li key={p}>{p}</li>)}</ul></div>}
                {sel.externalImports.length > 0 && <div><p className="font-medium">External packages</p><p className="font-mono text-xs text-muted">{sel.externalImports.join(', ')}</p></div>}
                {sel.unresolvedImports.length > 0 && <div><p className="font-medium text-warn">Unresolved imports</p><p className="font-mono text-xs text-muted">{sel.unresolvedImports.join(', ')}</p></div>}
              </div>
            )}
          </Card>
          <p className="mt-2 text-xs text-muted">{g.stats.files} files · {g.stats.importEdges} import edges · {g.stats.unresolvedImports} unresolved. Edges appear only when a static import resolves to a real file; nothing is guessed.</p>
          {g.notes.map((n) => <p key={n} className="mt-1 text-xs text-warn">{n}</p>)}
        </aside>
      </div>
    </div>
  );
}
