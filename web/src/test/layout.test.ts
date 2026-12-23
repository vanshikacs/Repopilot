import { describe, expect, it } from 'vitest';
import { layout } from '../components/RepositoryGraph';
import type { Graph, GraphNode } from '../lib/types';

const n = (id: string, type: 'file' | 'directory'): GraphNode => ({ id, type, label: id.split('/').pop()!, path: id, analyzed: true, externalImports: [], unresolvedImports: [] });

describe('graph layout', () => {
  const graph: Graph = {
    nodes: [n('root', 'directory'), n('root/src', 'directory'), n('root/src/b.js', 'file'), n('root/src/a.js', 'file'), n('root/README.md', 'file')],
    edges: [
      { id: '1', source: 'root', target: 'root/src', type: 'contains' },
      { id: '2', source: 'root/src', target: 'root/src/b.js', type: 'contains' },
      { id: '3', source: 'root/src', target: 'root/src/a.js', type: 'contains' },
      { id: '4', source: 'root', target: 'root/README.md', type: 'contains' }
    ],
    stats: { directories: 2, files: 3, containsEdges: 4, importEdges: 0, unresolvedImports: 0, truncated: false }, notes: []
  };
  it('places depth in columns and gives every node a unique row', () => {
    const p = layout(graph);
    expect(p.get('root')!.x).toBe(0);
    expect(p.get('root/src')!.x).toBeGreaterThan(0);
    expect(p.get('root/src/a.js')!.x).toBeGreaterThan(p.get('root/src')!.x);
    const ys = [...p.values()].map((v) => v.y);
    expect(new Set(ys).size).toBe(ys.length);
  });
  it('sorts directories first, then names, and is deterministic', () => {
    const p = layout(graph);
    expect(p.get('root/src')!.y).toBeLessThan(p.get('root/README.md')!.y);
    expect(p.get('root/src/a.js')!.y).toBeLessThan(p.get('root/src/b.js')!.y);
    expect([...layout(graph)]).toEqual([...p]);
  });
  it('still positions nodes with no containment edge', () => {
    const p = layout({ ...graph, edges: [] });
    expect(p.size).toBe(graph.nodes.length);
  });
});
