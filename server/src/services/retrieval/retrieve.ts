import { basename } from '../../lib/paths.js';
import type { Chunk, RepoFile, RetrievedChunk, Snapshot } from '../../types.js';

const STOPWORDS = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'to', 'of', 'in', 'on', 'for', 'and', 'or', 'it', 'its', 'this', 'that', 'with', 'as', 'at', 'by', 'from', 'do', 'does', 'did', 'how', 'what', 'where', 'which', 'when', 'why', 'i', 'my', 'me', 'we', 'you', 'can', 'should', 'not', 'but', 'if', 'then', 'there', 'after', 'before', 'than', 'has', 'have', 'had', 'get', 'gets', 'work', 'works', 'use', 'used', 'app', 'application']);

function stem(t: string): string {
  if (t.length > 5 && t.endsWith('ing')) return t.slice(0, -3);
  if (t.length > 4 && t.endsWith('ed')) return t.slice(0, -2);
  if (t.length > 4 && t.endsWith('es')) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith('s')) return t.slice(0, -1);
  return t;
}

export function tokenize(text: string): string[] {
  const spaced = text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-./\\:]+/g, ' ');
  const out: string[] = [];
  for (const raw of spaced.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOPWORDS.has(raw)) continue;
    out.push(stem(raw));
  }
  return out;
}

export interface Symbol {
  name: string;
  line: number;
  kind: 'function' | 'class' | 'method' | 'const';
}

const NOT_METHODS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'constructor']);

export function extractSymbols(file: Pick<RepoFile, 'content' | 'path'>): Symbol[] {
  const out: Symbol[] = [];
  const isPy = file.path.endsWith('.py');
  const lines = file.content.split('\n');
  lines.forEach((line, i) => {
    const n = i + 1;
    if (isPy) {
      const d = /^\s*(?:async\s+)?def\s+(\w+)/.exec(line);
      if (d) return void out.push({ name: d[1]!, line: n, kind: 'function' });
      const c = /^\s*class\s+(\w+)/.exec(line);
      if (c) out.push({ name: c[1]!, line: n, kind: 'class' });
      return;
    }
    const f = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*(\w+)/.exec(line);
    if (f) return void out.push({ name: f[1]!, line: n, kind: 'function' });
    const c = /^\s*(?:export\s+)?(?:default\s+)?class\s+(\w+)/.exec(line);
    if (c) return void out.push({ name: c[1]!, line: n, kind: 'class' });
    const a = /^\s*(?:export\s+)?const\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*(?::[^=]+)?=>/.exec(line);
    if (a) return void out.push({ name: a[1]!, line: n, kind: 'const' });
    const m = /^\s{2,}(?:async\s+)?(\w+)\s*\([^)]*\)\s*(?::[^{]+)?\{\s*$/.exec(line);
    if (m && !NOT_METHODS.has(m[1]!)) out.push({ name: m[1]!, line: n, kind: 'method' });
  });
  return out;
}

const CHUNK_LINES = 30;
const CHUNK_STRIDE = 25;

export function chunkFile(file: RepoFile): Chunk[] {
  const lines = file.content.split('\n');
  if (lines.length <= CHUNK_LINES + 10) return [{ path: file.path, startLine: 1, endLine: lines.length, text: file.content }];
  const chunks: Chunk[] = [];
  for (let start = 0; start < lines.length; start += CHUNK_STRIDE) {
    const end = Math.min(start + CHUNK_LINES, lines.length);
    chunks.push({ path: file.path, startLine: start + 1, endLine: end, text: lines.slice(start, end).join('\n') });
    if (end === lines.length) break;
  }
  return chunks;
}

interface IndexedChunk extends Chunk {
  tf: Map<string, number>;
  len: number;
  pathTokens: Set<string>;
  symbolTokens: Set<string>;
  isTest: boolean;
  isDoc: boolean;
}

export interface RetrievalIndex {
  chunks: IndexedChunk[];
  df: Map<string, number>;
  avgLen: number;
}

const indexCache = new WeakMap<Snapshot, RetrievalIndex>();

export function buildIndex(snapshot: Snapshot): RetrievalIndex {
  const hit = indexCache.get(snapshot);
  if (hit) return hit;
  const chunks: IndexedChunk[] = [];
  for (const file of Object.values(snapshot.files)) {
    if (file.kind === 'other') continue;
    const symbols = extractSymbols(file);
    const symbolTokens = new Set(symbols.flatMap((s) => tokenize(s.name)));
    const pathTokens = new Set(tokenize(file.path));
    for (const chunk of chunkFile(file)) {
      const tokens = [...tokenize(chunk.text), ...pathTokens, ...pathTokens]; // path tokens weighted x2
      const tf = new Map<string, number>();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      chunks.push({ ...chunk, tf, len: tokens.length, pathTokens, symbolTokens, isTest: file.kind === 'test', isDoc: file.kind === 'doc' });
    }
  }
  const df = new Map<string, number>();
  for (const c of chunks) for (const t of c.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avgLen = chunks.reduce((s, c) => s + c.len, 0) / Math.max(chunks.length, 1);
  const index = { chunks, df, avgLen };
  indexCache.set(snapshot, index);
  return index;
}

/**
 * Small, general concept groups used for query expansion. Everyday phrasing ("after refresh") rarely matches
 * the identifiers used in code ("save", "storage"), so a query word in `strong` or `weak` also searches the
 * `add` terms at reduced weight. Strong triggers are words that specifically imply the concept ("reload"
 * implies persistence); weak triggers are common in plain symptom descriptions ("shows as incomplete" does
 * NOT imply rendering code), so they contribute much less. This is a heuristic, not semantic search, and
 * expanded matches are labelled as "related-term" in the retrieval reasons.
 */
const STRONG_WEIGHT = 0.8;
const WEAK_WEIGHT = 0.3;
const CONCEPT_GROUPS: Array<{ strong: string[]; weak: string[]; add: string[] }> = [
  { strong: ['refresh', 'reload', 'restart', 'relaunch', 'reopen', 'reboot'], weak: ['lost', 'disappear', 'forget', 'reset', 'vanish', 'gone'], add: ['persist', 'save', 'storage', 'load', 'serialize', 'restore'] },
  { strong: ['save', 'saved', 'persist', 'persisted', 'store', 'stored'], weak: [], add: ['storage', 'load', 'serialize', 'write'] },
  { strong: ['render', 'display', 'draw', 'html', 'markup', 'ui'], weak: ['show', 'appear', 'visible', 'look'], add: ['render', 'view', 'component', 'html'] },
  { strong: ['login', 'signin', 'logout', 'password'], weak: [], add: ['auth', 'session', 'token', 'user'] },
  { strong: ['crash', 'exception'], weak: ['error', 'fail', 'broken'], add: ['throw', 'catch', 'error', 'test'] },
  { strong: ['slow', 'performance', 'lag'], weak: [], add: ['cache', 'loop', 'async', 'query'] },
  { strong: ['route', 'endpoint', 'api'], weak: ['request'], add: ['router', 'handler', 'controller', 'fetch'] },
  { strong: ['config', 'setting', 'environment'], weak: [], add: ['env', 'option', 'configuration'] }
];

export function expandQuery(base: string[]): Map<string, { weight: number; expanded: boolean }> {
  const weights = new Map<string, { weight: number; expanded: boolean }>();
  for (const t of base) weights.set(t, { weight: 1, expanded: false });
  const baseSet = new Set(base);
  for (const g of CONCEPT_GROUPS) {
    const weight = g.strong.some((w) => baseSet.has(stem(w))) ? STRONG_WEIGHT : g.weak.some((w) => baseSet.has(stem(w))) ? WEAK_WEIGHT : 0;
    if (!weight) continue;
    for (const a of g.add) {
      const s = stem(a);
      const cur = weights.get(s);
      if (cur && !cur.expanded) continue; // a word the user actually typed always keeps full weight
      if (!cur || cur.weight < weight) weights.set(s, { weight, expanded: true });
    }
  }
  return weights;
}

export interface RetrieveOptions {
  topK?: number;
  maxPerFile?: number;
  /** Slightly favour test files (used by diagnosis, where failing tests are strong evidence). */
  preferTests?: boolean;
  /** Multiplier for documentation files (README etc.). Diagnosis uses <1 because docs describe, source decides. */
  docWeight?: number;
  /** Add import neighbours of the strongest non-doc hit, up to this many hops, with a decaying score. */
  expandImports?: boolean | 1 | 2;
}

export function retrieve(snapshot: Snapshot, query: string, opts: RetrieveOptions = {}): RetrievedChunk[] {
  const { topK = 6, maxPerFile = 2, preferTests = false, docWeight = 1, expandImports = false } = opts;
  const index = buildIndex(snapshot);
  const qTokens = [...new Set(tokenize(query))];
  if (qTokens.length === 0 || index.chunks.length === 0) return [];
  const weights = expandQuery(qTokens);

  const N = index.chunks.length;
  const k1 = 1.4;
  const b = 0.75;
  const scored: RetrievedChunk[] = [];

  for (const c of index.chunks) {
    let score = 0;
    const matched: string[] = [];
    const expandedMatched: string[] = [];
    const pathMatched: string[] = [];
    const symbolMatched: string[] = [];
    for (const [t, { weight, expanded }] of weights) {
      const tf = c.tf.get(t) ?? 0;
      if (tf > 0) {
        const df = index.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        score += weight * idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * c.len) / index.avgLen)));
        (expanded ? expandedMatched : matched).push(t);
      }
      if (c.pathTokens.has(t)) {
        score += 1.5 * weight;
        pathMatched.push(t);
      }
      if (c.symbolTokens.has(t)) {
        score += 1.0 * weight;
        symbolMatched.push(t);
      }
    }
    if (score <= 0) continue;
    if (preferTests && c.isTest) score *= 1.1;
    if (c.isDoc) score *= docWeight;
    const reasons: string[] = [];
    if (matched.length) reasons.push(`text match: ${matched.slice(0, 6).join(', ')}`);
    if (expandedMatched.length) reasons.push(`related-term match: ${expandedMatched.slice(0, 5).join(', ')}`);
    if (pathMatched.length) reasons.push(`path match: ${pathMatched.slice(0, 4).join(', ')}`);
    if (symbolMatched.length) reasons.push(`symbol match: ${symbolMatched.slice(0, 4).join(', ')}`);
    scored.push({ path: c.path, startLine: c.startLine, endLine: c.endLine, text: c.text, score, reasons });
  }

  scored.sort((a, b2) => b2.score - a.score || a.path.localeCompare(b2.path) || a.startLine - b2.startLine);
  const picked: RetrievedChunk[] = [];
  const perFile = new Map<string, number>();
  for (const c of scored) {
    if (picked.length >= topK) break;
    const n = perFile.get(c.path) ?? 0;
    if (n >= maxPerFile) continue;
    perFile.set(c.path, n + 1);
    picked.push(c);
  }

  const anchor = picked.find((p) => snapshot.files[p.path]?.kind !== 'doc');
  if (expandImports && anchor) {
    const maxHops = expandImports === 2 ? 2 : 1;
    const adjacency = new Map<string, Set<string>>();
    for (const e of snapshot.imports) {
      if (e.status !== 'resolved' || !e.to) continue;
      (adjacency.get(e.from) ?? adjacency.set(e.from, new Set()).get(e.from)!).add(e.to);
      (adjacency.get(e.to) ?? adjacency.set(e.to, new Set()).get(e.to)!).add(e.from);
    }
    const visited = new Set<string>([anchor.path]);
    let frontier = [anchor.path];
    let added = 0;
    for (let hop = 1; hop <= maxHops && added < 4; hop++) {
      const next: string[] = [];
      for (const cur of frontier) {
        for (const path of [...(adjacency.get(cur) ?? [])].sort()) {
          if (visited.has(path)) continue;
          visited.add(path);
          next.push(path);
          const file = snapshot.files[path];
          if (!file || file.kind === 'doc' || picked.some((p) => p.path === path) || added >= 4) continue;
          const chunk = chunkFile(file)[0]!;
          const decay = hop === 1 ? 0.25 : 0.15;
          picked.push({ ...chunk, score: anchor.score * decay, reasons: [`${hop === 1 ? 'direct' : 'two-hop'} import neighbour of ${basename(anchor.path)}`] });
          added += 1;
        }
      }
      frontier = next;
    }
  }
  return picked;
}

/** Collapse chunk hits into ranked files (score = best chunk). */
export function rankFiles(chunks: RetrievedChunk[]): Array<{ path: string; score: number; reasons: string[] }> {
  const byFile = new Map<string, { path: string; score: number; reasons: Set<string> }>();
  for (const c of chunks) {
    const cur = byFile.get(c.path) ?? { path: c.path, score: 0, reasons: new Set<string>() };
    cur.score = Math.max(cur.score, c.score);
    for (const r of c.reasons) cur.reasons.add(r);
    byFile.set(c.path, cur);
  }
  return [...byFile.values()].sort((a, b) => b.score - a.score).map((f) => ({ path: f.path, score: f.score, reasons: [...f.reasons] }));
}
