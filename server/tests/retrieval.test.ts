import { beforeAll, describe, expect, it } from 'vitest';
import { buildFactsOverview } from '../src/services/analysis/overview.js';
import { retrieveForQuestion } from '../src/services/ai/tasks.js';
import { validateReference, validateReferences } from '../src/services/retrieval/references.js';
import { extractSymbols, rankFiles, retrieve, tokenize } from '../src/services/retrieval/retrieve.js';
import type { Snapshot } from '../src/types.js';
import { fixtureSnapshot, fakeSnapshot } from './snapshotHelper.js';
import { SAMPLE_REPO } from './helpers.js';

let snap: Snapshot;
beforeAll(async () => { snap = await fixtureSnapshot(); });

describe('retrieval ranking on the demo fixture', () => {
  it('finds the persistence module for a question about saving the completed flag', () => {
    const hits = retrieve(snap, 'Where is the completed flag saved to storage?', { topK: 6 });
    expect(rankFiles(hits).map((f) => f.path).slice(0, 3)).toContain('src/storage.js');
  });
  it('finds the renderer for an HTML question and the list module for an add question', () => {
    expect(rankFiles(retrieve(snap, 'How are tasks rendered as HTML?', { topK: 6 })).map((f) => f.path).slice(0, 3)).toContain('src/TaskItem.js');
    expect(rankFiles(retrieve(snap, 'Which file adds a new task to the list?', { topK: 6 })).map((f) => f.path).slice(0, 3)).toContain('src/taskList.js');
  });
  it('surfaces the entry point for "where does the app start"', () => {
    const facts = buildFactsOverview(snap);
    const hits = retrieveForQuestion(snap, facts, 'Where does the application start?');
    expect(rankFiles(hits).map((f) => f.path).slice(0, 3)).toContain('src/index.js');
  });
  it('returns nothing for a query with no matching vocabulary (no padding with unrelated files)', () => {
    expect(retrieve(snap, 'zxqv wvutsr plugh', { topK: 6 })).toEqual([]);
    expect(retrieve(snap, '   ', { topK: 6 })).toEqual([]);
  });
  it('keeps chunks bounded and with real line ranges', () => {
    for (const h of retrieve(snap, 'task storage', { topK: 8 })) {
      const f = snap.files[h.path]!;
      expect(h.startLine).toBeGreaterThanOrEqual(1);
      expect(h.endLine).toBeLessThanOrEqual(f.lineCount);
      expect(h.text.length).toBeLessThan(6000);
    }
  });
  it('tokenizes camelCase and snake_case identifiers, drops stopwords and stems plurals', () => {
    expect(tokenize('createTaskList and save_tasks')).toEqual(['create', 'task', 'list', 'save', 'task']);
  });
  it('extracts symbols with line numbers', () => {
    const syms = extractSymbols(snap.files['src/storage.js']!);
    expect(syms.map((s) => s.name)).toContain('createStorage');
    expect(syms.every((s) => s.line >= 1)).toBe(true);
  });
  it('works on a different (non-fixture) repository', async () => {
    const other = await fakeSnapshot(SAMPLE_REPO);
    expect(rankFiles(retrieve(other, 'createNote function', { topK: 5 }))[0]!.path).toMatch(/notes/);
  });
});

describe('reference validation (citations are only evidence if they exist)', () => {
  it('verifies real files and ranges', () => {
    expect(validateReference(snap, { path: 'src/storage.js', startLine: 5, endLine: 12 }).verified).toBe(true);
    expect(validateReference(snap, { path: 'src/storage.js' }).verified).toBe(true);
  });
  it('rejects fabricated files, out-of-range lines, inverted ranges and traversal', () => {
    expect(validateReference(snap, { path: 'src/nope.js', startLine: 1 }).verified).toBe(false);
    expect(validateReference(snap, { path: 'src/storage.js', startLine: 900, endLine: 905 }).verified).toBe(false);
    expect(validateReference(snap, { path: 'src/storage.js', startLine: 10, endLine: 2 }).verified).toBe(false);
    expect(validateReference(snap, { path: 'src/storage.js', startLine: 0 }).verified).toBe(false);
    expect(validateReference(snap, { path: '../../etc/passwd', startLine: 1 }).verified).toBe(false);
    expect(validateReference(snap, { path: 42 as unknown as string }).verified).toBe(false);
  });
  it('de-duplicates references', () => {
    expect(validateReferences(snap, [{ path: 'src/storage.js', startLine: 1 }, { path: 'src/storage.js', startLine: 1 }])).toHaveLength(1);
  });
});

/* Generalisation guard: the concept-expansion heuristic was adjusted after a miss on the demo fixture.
   These cases use a DIFFERENT repository with different vocabulary so the change is not only validated
   against the code it was tuned on. */
import { expandQuery } from '../src/services/retrieval/retrieve.js';

const INVENTORY: Record<string, string> = {
  'README.md': '# Inventory\nTracks stock levels for a small shop.\n',
  'package.json': '{"name":"inventory","scripts":{"test":"node --test"}}',
  'src/index.js': "import { StockView } from './view.js';\nimport { loadStock, saveStock } from './db.js';\nexport function main() { return StockView(loadStock()); }\n",
  'src/db.js': "const KEY = 'stock';\nexport function saveStock(items) {\n  localStorage.setItem(KEY, JSON.stringify(items.map((i) => ({ sku: i.sku }))));\n}\nexport function loadStock() {\n  return JSON.parse(localStorage.getItem(KEY) ?? '[]');\n}\n",
  'src/view.js': "export function StockView(items) {\n  return `<table>${items.map((i) => `<tr><td>${i.sku}</td><td>${i.count}</td></tr>`).join('')}</table>`;\n}\n",
  'src/pricing.js': "export function totalPrice(items) {\n  return items.reduce((sum, i) => sum + i.price * i.count, 0);\n}\n",
  'tests/pricing.test.js': "import { totalPrice } from '../src/pricing.js';\nimport test from 'node:test';\ntest('total', () => totalPrice([]));\n"
};

describe('retrieval generalises beyond the demo fixture', () => {
  let inv: Snapshot;
  beforeAll(async () => { inv = await fakeSnapshot(INVENTORY); });
  const top = (q: string, opts = {}) => rankFiles(retrieve(inv, q, { topK: 8, maxPerFile: 1, ...opts })).map((f) => f.path);

  it('"after restart" style symptoms point at persistence code, not rendering code', () => {
    expect(top('The stock count shows as zero after I restart the app')[0]).toBe('src/db.js');
    expect(top('Items I added are lost when I reload the page')[0]).toBe('src/db.js');
  });
  it('explicit rendering vocabulary still finds the view', () => {
    expect(top('The table is not rendered with the right columns')[0]).toBe('src/view.js');
    expect(top('How is the HTML produced?')[0]).toBe('src/view.js');
  });
  it('a plain symptom with no concept trigger is ranked by ordinary text match', () => {
    expect(top('total price is wrong')[0]).toMatch(/pricing/);
  });
});

describe('expandQuery', () => {
  it('weights strong triggers above weak ones, and expanded terms are flagged', () => {
    const strong = expandQuery(['refresh']);
    const weak = expandQuery(['show']);
    expect(strong.get('storage')).toEqual({ weight: 0.8, expanded: true });
    expect(weak.get('render')).toEqual({ weight: 0.3, expanded: true });
    expect(strong.get('refresh')).toEqual({ weight: 1, expanded: false });
  });
  it('never down-weights a word the user actually typed', () => {
    expect(expandQuery(['refresh', 'storage']).get('storage')).toEqual({ weight: 1, expanded: false });
  });
  it('adds nothing for ordinary words', () => {
    expect([...expandQuery(['banana']).keys()]).toEqual(['banana']);
  });
});
