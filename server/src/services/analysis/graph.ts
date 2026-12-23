import { basename, dirname } from '../../lib/paths.js';
import type { Snapshot } from '../../types.js';

export interface GraphNode {
  id: string;
  type: 'directory' | 'file';
  label: string;
  path: string;
  kind?: string;
  language?: string;
  /** true when the file contents were retrieved and analysed */
  analyzed: boolean;
  externalImports: string[];
  unresolvedImports: string[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  /** "contains" = folder tree only. "imports" = static import found in source. These are never mixed. */
  type: 'contains' | 'imports';
}

export interface RepoGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  stats: { directories: number; files: number; containsEdges: number; importEdges: number; unresolvedImports: number; truncated: boolean };
  notes: string[];
}

export const GRAPH_NODE_CAP = 400;
export const ROOT_ID = '.';

export function buildGraph(snapshot: Snapshot): RepoGraph {
  const notes: string[] = [];
  const ext = new Map<string, Set<string>>();
  const unres = new Map<string, Set<string>>();
  for (const e of snapshot.imports) {
    if (e.status === 'external') (ext.get(e.from) ?? ext.set(e.from, new Set()).get(e.from)!).add(e.specifier);
    if (e.status === 'unresolved') (unres.get(e.from) ?? unres.set(e.from, new Set()).get(e.from)!).add(e.specifier);
  }

  const importFiles = new Set<string>();
  for (const e of snapshot.imports) if (e.status === 'resolved' && e.to) { importFiles.add(e.from); importFiles.add(e.to); }

  let fileEntries = snapshot.tree.filter((t) => t.type === 'file');
  let truncated = false;
  if (fileEntries.length + snapshot.tree.filter((t) => t.type === 'dir').length > GRAPH_NODE_CAP) {
    truncated = true;
    // Prefer files that were analysed or take part in import edges.
    fileEntries = fileEntries
      .filter((f) => snapshot.files[f.path] || importFiles.has(f.path))
      .sort((a, b) => Number(importFiles.has(b.path)) - Number(importFiles.has(a.path)) || a.path.localeCompare(b.path))
      .slice(0, GRAPH_NODE_CAP - 40);
    notes.push(`The graph shows the ${fileEntries.length} most relevant files out of ${snapshot.limits.totalFilesInTree}.`);
  }

  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  nodes.set(ROOT_ID, { id: ROOT_ID, type: 'directory', label: snapshot.repo.name, path: '', analyzed: false, externalImports: [], unresolvedImports: [] });

  const ensureDir = (dir: string): void => {
    if (!dir || nodes.has(dir)) return;
    const parent = dirname(dir);
    ensureDir(parent);
    nodes.set(dir, { id: dir, type: 'directory', label: basename(dir), path: dir, analyzed: false, externalImports: [], unresolvedImports: [] });
    edges.push({ id: `c:${parent || ROOT_ID}->${dir}`, source: parent || ROOT_ID, target: dir, type: 'contains' });
  };

  for (const f of fileEntries) {
    const dir = dirname(f.path);
    ensureDir(dir);
    const file = snapshot.files[f.path];
    nodes.set(f.path, {
      id: f.path,
      type: 'file',
      label: basename(f.path),
      path: f.path,
      kind: file?.kind,
      language: file?.language,
      analyzed: Boolean(file),
      externalImports: [...(ext.get(f.path) ?? [])].slice(0, 20),
      unresolvedImports: [...(unres.get(f.path) ?? [])].slice(0, 20)
    });
    edges.push({ id: `c:${dir || ROOT_ID}->${f.path}`, source: dir || ROOT_ID, target: f.path, type: 'contains' });
  }

  let importEdges = 0;
  const seen = new Set<string>();
  for (const e of snapshot.imports) {
    if (e.status !== 'resolved' || !e.to || !nodes.has(e.from) || !nodes.has(e.to)) continue;
    const id = `i:${e.from}->${e.to}`;
    if (seen.has(id)) continue;
    seen.add(id);
    edges.push({ id, source: e.from, target: e.to, type: 'imports' });
    importEdges += 1;
  }

  const unresolvedImports = snapshot.imports.filter((e) => e.status === 'unresolved').length;
  if (unresolvedImports) notes.push(`${unresolvedImports} import(s) could not be resolved and are not drawn as edges.`);
  if (snapshot.unsupportedImportFiles.length) notes.push('Import edges are only extracted for JavaScript/TypeScript and Python.');
  if (importEdges === 0) notes.push('No import relationships were identified, so only the folder structure is shown.');

  const all = [...nodes.values()];
  return {
    nodes: all,
    edges,
    stats: {
      directories: all.filter((n) => n.type === 'directory').length,
      files: all.filter((n) => n.type === 'file').length,
      containsEdges: edges.length - importEdges,
      importEdges,
      unresolvedImports,
      truncated
    },
    notes
  };
}
