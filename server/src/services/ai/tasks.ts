import type { Config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import {
  ChatAnswerSchema,
  FileExplanationSchema,
  OverviewNarrativeSchema,
  type RefInput
} from '../../schemas/index.js';
import type { EvidenceBasis, Reference, RepoFile, Snapshot } from '../../types.js';
import type { FileFacts } from '../analysis/fileFacts.js';
import type { FactsOverview } from '../analysis/overview.js';
import { chunkFile, retrieve } from '../retrieval/retrieve.js';
import { validateReferences } from '../retrieval/references.js';
import type { AIProvider } from './provider.js';
import { fileListing, renderEvidence, repoHeader, SAFETY_PREAMBLE } from './prompts.js';
import { runStructured, type AiMeta } from './structured.js';

export interface AiContext {
  ai: AIProvider;
  config: Config;
}

/** A claim can only be "confirmed" if at least one of its references is verified against the snapshot. */
export function enforceBasis(basis: EvidenceBasis, refs: Reference[]): EvidenceBasis {
  if (basis === 'confirmed' && !refs.some((r) => r.verified)) return 'unverified';
  return basis;
}

export interface OverviewNarrative {
  purpose: string;
  problem: string;
  architecture: string;
  beginnerFocus: string[];
  claims: Array<{ text: string; basis: EvidenceBasis; refs: Reference[] }>;
}

export async function generateOverviewNarrative(ctx: AiContext, snapshot: Snapshot, facts: FactsOverview): Promise<{ data: OverviewNarrative; meta: AiMeta }> {
  const priority = Object.values(snapshot.files)
    .filter((f) => f.kind !== 'other')
    .sort((a, b) => score(b, facts) - score(a, facts))
    .slice(0, 14);
  const chunks = priority.flatMap((f) => {
    const all = chunkFile(f);
    return [all[0]!];
  });
  const evidence = renderEvidence(chunks, ctx.config.limits.maxContextChars);

  const user = `${repoHeader(snapshot)}

Files in the repository:
${fileListing(snapshot)}

Facts extracted deterministically by RepoPilot (not AI):
${JSON.stringify({ languages: facts.stack.languages, frameworks: facts.stack.frameworks.map((f) => f.name), entryPoints: facts.entryPoints.map((e) => e.path), commands: facts.commands.map((c) => c.name) })}

Evidence (first lines of the most important files):
${evidence.text}

Write a beginner-friendly overview. Reply with JSON of this shape:
{"purpose": string, "problem": string, "architecture": string, "beginnerFocus": [string], "claims": [{"text": string, "basis": "confirmed"|"inferred"|"unverified", "refs": [{"path": string, "startLine": number, "endLine": number}]}]}
Rules: every claim about a specific file needs a ref copied from the evidence. Use "inferred" for deductions and "unverified" when unsure. Do not say the application was run.`;

  const { data, meta } = await runStructured({ ai: ctx.ai, system: SAFETY_PREAMBLE, user, schema: OverviewNarrativeSchema, maxTokens: ctx.config.groq.maxOutputTokens });
  return {
    meta,
    data: {
      ...data,
      claims: data.claims.map((c) => {
        const refs = validateReferences(snapshot, c.refs);
        return { text: c.text, basis: enforceBasis(c.basis, refs), refs };
      })
    }
  };
}

function score(f: RepoFile, facts: FactsOverview): number {
  let s = 0;
  if (facts.entryPoints.some((e) => e.path === f.path)) s += 100;
  if (f.kind === 'doc' && !f.path.includes('/')) s += 90;
  if (f.path.endsWith('package.json') || f.path.endsWith('pyproject.toml')) s += 80;
  if (f.kind === 'source') s += 50;
  if (f.kind === 'test') s += 20;
  return s - f.path.split('/').length;
}

export interface FileExplanation {
  responsibility: string;
  explanation: string;
  inputsOutputs: string;
  relationships: string;
  keyParts: Array<{ name: string; description: string; line?: number }>;
  limitations: string[];
  refs: Reference[];
}

const MAX_FILE_PROMPT_CHARS = 14_000;

export async function explainFileWithAi(ctx: AiContext, snapshot: Snapshot, file: RepoFile, facts: FileFacts): Promise<{ data: FileExplanation; meta: AiMeta }> {
  // Large files: send the most relevant windows (symbol neighbourhoods) rather than everything, preserving line numbers.
  const chunks = file.content.length <= MAX_FILE_PROMPT_CHARS ? [{ path: file.path, startLine: 1, endLine: file.lineCount, text: file.content }] : pickWindows(file, facts);
  const evidence = renderEvidence(chunks, MAX_FILE_PROMPT_CHARS);
  const user = `${repoHeader(snapshot)}

Deterministic facts about ${file.path}: ${JSON.stringify({ lines: file.lineCount, symbols: facts.symbols.slice(0, 20), imports: facts.imports.slice(0, 20), importedBy: facts.importedBy, relatedTests: facts.relatedTests })}

${evidence.text}
${evidence.included < chunks.length ? '\n(Note: the file was too large; only the windows above were provided.)' : ''}

Explain this file for a beginner. Reply with JSON of this shape:
{"responsibility": string, "explanation": string, "inputsOutputs": string, "relationships": string, "keyParts": [{"name": string, "description": string, "line": number}], "limitations": [string], "refs": [{"path": string, "startLine": number, "endLine": number}]}
Only use line numbers visible in the evidence.`;
  const { data, meta } = await runStructured({ ai: ctx.ai, system: SAFETY_PREAMBLE, user, schema: FileExplanationSchema, maxTokens: ctx.config.groq.maxOutputTokens });
  const refs = validateReferences(snapshot, data.refs.length ? data.refs : [{ path: file.path }]);
  const limitations = [...data.limitations];
  if (evidence.included < chunks.length || file.content.length > MAX_FILE_PROMPT_CHARS) limitations.push('This file is large; only selected sections were analysed.');
  return { data: { ...data, limitations, refs }, meta };
}

function pickWindows(file: RepoFile, facts: FileFacts) {
  const lines = file.content.split('\n');
  const starts = new Set<number>([1]);
  for (const s of facts.symbols.slice(0, 12)) starts.add(Math.max(1, s.line - 2));
  return [...starts]
    .sort((a, b) => a - b)
    .map((start) => ({ path: file.path, startLine: start, endLine: Math.min(lines.length, start + 24), text: lines.slice(start - 1, Math.min(lines.length, start + 24)).join('\n') }));
}

export interface ChatAnswer {
  answer: string;
  basis: EvidenceBasis;
  references: Reference[];
  insufficientEvidence: boolean;
  suggestedNext: string[];
}

const ENTRY_INTENT = /\b(start|starts|begin|entry|entrypoint|boot|launch|main)\b/i;

export function retrieveForQuestion(snapshot: Snapshot, facts: FactsOverview, question: string) {
  const hits = retrieve(snapshot, question, { topK: 8, expandImports: 1 });
  if (ENTRY_INTENT.test(question)) {
    for (const e of facts.entryPoints.slice(0, 2)) {
      const file = snapshot.files[e.path];
      if (!file || hits.some((h) => h.path === e.path)) continue;
      const first = chunkFile(file)[0]!;
      hits.unshift({ ...first, score: 10, reasons: [`entry point (${e.basis}): ${e.reason}`] });
    }
  }
  return hits;
}

export async function answerQuestionWithAi(
  ctx: AiContext,
  snapshot: Snapshot,
  question: string,
  hits: ReturnType<typeof retrieveForQuestion>,
  history: Array<{ role: 'user' | 'assistant'; content: string }> = []
): Promise<{ data: ChatAnswer; meta: AiMeta }> {
  if (hits.length === 0) throw new AppError('INTERNAL', 'answerQuestionWithAi requires retrieved evidence.');
  const evidence = renderEvidence(hits, ctx.config.limits.maxContextChars);
  const convo = history.slice(-4).map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 600)}`).join('\n');
  const user = `${repoHeader(snapshot)}

${convo ? `Earlier conversation (context only, not evidence):\n${convo}\n\n` : ''}Evidence retrieved for the question:
${evidence.text}

Question: ${question}

Reply with JSON of this shape:
{"answer": string, "basis": "confirmed"|"inferred"|"unverified", "references": [{"path": string, "startLine": number, "endLine": number}], "insufficientEvidence": boolean, "suggestedNext": [string]}
Answer only from the evidence. If it does not contain the answer, set insufficientEvidence=true and say what to inspect next.`;
  const { data, meta } = await runStructured({ ai: ctx.ai, system: SAFETY_PREAMBLE, user, schema: ChatAnswerSchema, maxTokens: ctx.config.groq.maxOutputTokens });
  const references = validateReferences(snapshot, data.references as RefInput[]);
  return { meta, data: { answer: data.answer, basis: enforceBasis(data.basis, references), references, insufficientEvidence: data.insufficientEvidence, suggestedNext: data.suggestedNext } };
}
