import { randomUUID } from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import { DiagnosisModelSchema } from '../../schemas/index.js';
import type { Reference, RetrievedChunk, Snapshot } from '../../types.js';
import { renderEvidence, repoHeader, SAFETY_PREAMBLE } from '../ai/prompts.js';
import { runStructured, type AiMeta } from '../ai/structured.js';
import type { AiContext } from '../ai/tasks.js';
import { rankFiles, retrieve } from '../retrieval/retrieve.js';
import { validateReference } from '../retrieval/references.js';
import type { Reproduction } from '../verification/reproduce.js';

export interface DiagnosisCandidate {
  id: string;
  summary: string;
  files: string[];
  evidence: Array<{ ref: Reference; whyItMatters: string }>;
  /** A label chosen by the model (or 'low' for keyword leads). It is NOT a calibrated probability. */
  confidence: 'high' | 'medium' | 'low';
  verifyBy: string;
  risks: string;
}

export type AiStatus =
  | { state: 'used'; model: string }
  | { state: 'not_configured'; message: string }
  | { state: 'unavailable'; message: string }
  | { state: 'invalid_output'; message: string };

export interface DiagnosisRecord {
  id: string;
  createdAt: string;
  mode: 'ai' | 'heuristic';
  aiStatus: AiStatus;
  report: { description: string; expected?: string; error?: string };
  reportedBehavior: { expected: string; actual: string; reproduction: string };
  observedFacts: string[];
  reproduction: Reproduction | null;
  candidates: DiagnosisCandidate[];
  missingEvidence: string[];
  nextInvestigation: string;
  retrieved: Array<{ path: string; startLine: number; endLine: number; score: number; reasons: string[] }>;
  aiMeta?: AiMeta;
}

export interface DiagnoseInput {
  description: string;
  expected?: string;
  error?: string;
}

function importers(snapshot: Snapshot, path: string): string[] {
  return [...new Set(snapshot.imports.filter((e) => e.to === path).map((e) => e.from))].slice(0, 6);
}

function reproductionFacts(rep: Reproduction | null): { facts: string[]; queryExtra: string; firstFailureRef?: { path: string; line: number; name: string } } {
  if (!rep) return { facts: [], queryExtra: '' };
  if (!rep.available) return { facts: [`Reproduction was not run: ${rep.reason}`], queryExtra: '' };
  const r = rep.run;
  const facts = [`Ran the project's tests unpatched: ${r.tests.pass}/${r.tests.total} passed, ${r.tests.fail} failed (exit code ${r.exitCode}).`];
  for (const f of r.failures.slice(0, 5)) facts.push(`Failing test: "${f.name}"${f.location ? ` at ${f.location.path}:${f.location.line}` : ''}${f.message ? ` — ${f.message}` : ''}`);
  const first = r.failures.find((f) => f.location);
  return {
    facts,
    queryExtra: r.failures.map((f) => `${f.name} ${f.message ?? ''} ${f.location?.path ?? ''}`).join(' '),
    firstFailureRef: first?.location ? { path: first.location.path, line: first.location.line, name: first.name } : undefined
  };
}

function heuristicCandidates(snapshot: Snapshot, hits: RetrievedChunk[]): DiagnosisCandidate[] {
  const ranked = rankFiles(hits).filter((f) => snapshot.files[f.path]?.kind !== 'doc');
  const sources = ranked.filter((f) => snapshot.files[f.path]?.kind === 'source');
  const pick = (sources.length >= 2 ? sources : ranked).slice(0, 3);
  return pick.map((f, i) => {
    const best = hits.filter((h) => h.path === f.path).sort((a, b) => b.score - a.score)[0]!;
    const ref = validateReference(snapshot, { path: f.path, startLine: best.startLine, endLine: best.endLine });
    const imp = importers(snapshot, f.path);
    return {
      id: `c${i + 1}`,
      summary: `Keyword lead: ${f.path} matches the report. This is a retrieval match, not a diagnosed cause.`,
      files: [f.path],
      evidence: [{ ref, whyItMatters: `Matched on: ${f.reasons.join('; ') || 'overall relevance'}.` }],
      confidence: 'low' as const,
      verifyBy: `Read ${f.path} lines ${best.startLine}-${best.endLine} and compare what the code does with the expected behaviour; add a focused test or log statement to confirm.`,
      risks: imp.length ? `Other files import this module (${imp.join(', ')}); a change here can affect them.` : 'No importers were found by static analysis.'
    };
  });
}

export interface DiagnoseDeps {
  /** Present when an AI provider is configured; absent means heuristic mode. */
  ai: AiContext | null;
  notConfiguredReason: string;
}

export async function diagnose(snapshot: Snapshot, input: DiagnoseInput, reproduction: Reproduction | null, deps: DiagnoseDeps): Promise<DiagnosisRecord> {
  const rep = reproductionFacts(reproduction);
  const query = [input.description, input.expected ?? '', input.error ?? '', rep.queryExtra].join('\n');
  const hits = retrieve(snapshot, query, { topK: 8, preferTests: true, docWeight: 0.6, expandImports: 2 });
  const retrieved = hits.map(({ path, startLine, endLine, score, reasons }) => ({ path, startLine, endLine, score: Math.round(score * 100) / 100, reasons }));

  const base = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    report: { description: input.description, expected: input.expected, error: input.error },
    reproduction,
    retrieved
  };

  const failureRef = rep.firstFailureRef;
  const nextFromFailure = failureRef ? `Open ${failureRef.path}:${failureRef.line} (the failing assertion for "${failureRef.name}"), then follow the modules it imports to the code that sets the value being asserted.` : undefined;

  if (hits.length === 0) {
    return {
      ...base,
      mode: 'heuristic',
      aiStatus: { state: 'not_configured', message: deps.notConfiguredReason },
      reportedBehavior: { expected: input.expected ?? 'Not stated', actual: input.description, reproduction: input.error ?? 'Not provided' },
      observedFacts: [...rep.facts, 'No file in the retrieved snapshot matched the words in the report.'],
      candidates: [],
      missingEvidence: ['No relevant code was found. Add file names, function names, UI text or an error message to the report.'],
      nextInvestigation: nextFromFailure ?? 'Describe where in the product the problem appears (screen, feature or command) and include any error text.'
    };
  }

  const heuristic = (aiStatus: AiStatus): DiagnosisRecord => ({
    ...base,
    mode: 'heuristic',
    aiStatus,
    reportedBehavior: { expected: input.expected ?? 'Not stated in the report', actual: input.description, reproduction: input.error ?? (reproduction?.available ? 'See the observed facts: the project’s tests were run for real.' : 'Not provided') },
    observedFacts: [...rep.facts, `${hits.length} code region(s) matched the report by keyword retrieval.`],
    candidates: heuristicCandidates(snapshot, hits),
    missingEvidence: ['No AI-generated hypothesis: the leads below are keyword matches ranked by relevance and do not explain the cause.'],
    nextInvestigation: nextFromFailure ?? `Start with ${hits[0]!.path}:${hits[0]!.startLine}-${hits[0]!.endLine}, the strongest match, and compare it with the expected behaviour.`
  });

  if (!deps.ai) return heuristic({ state: 'not_configured', message: deps.notConfiguredReason });

  const evidence = renderEvidence(hits, deps.ai.config.limits.maxContextChars);
  const user = `${repoHeader(snapshot)}

User report:
- What is broken: ${input.description}
- Expected: ${input.expected ?? '(not stated)'}
- Observed error / failing test output: ${input.error ?? '(not provided)'}

Facts observed by RepoPilot (real test run, not AI):
${rep.facts.length ? rep.facts.map((f) => `- ${f}`).join('\n') : '- (no test run available)'}

Retrieved evidence:
${evidence.text}

Diagnose the most likely causes. Reply with JSON of this shape:
{"reportedBehavior": {"expected": string, "actual": string, "reproduction": string},
 "observedFacts": [string],
 "candidates": [{"summary": string, "files": [string], "evidence": [{"ref": {"path": string, "startLine": number, "endLine": number}, "whyItMatters": string}], "confidence": "high"|"medium"|"low", "verifyBy": string, "risks": string}],
 "missingEvidence": [string],
 "nextInvestigation": string}
Rules: observedFacts are things directly visible in the evidence or the test run; put guesses only in candidates. Cite only line ranges that appear in the evidence. Use "low" confidence unless the evidence directly shows the defect. Say what evidence is missing.`;

  try {
    const { data, meta } = await runStructured({ ai: deps.ai.ai, system: SAFETY_PREAMBLE, user, schema: DiagnosisModelSchema, maxTokens: deps.ai.config.groq.maxOutputTokens });
    const candidates: DiagnosisCandidate[] = data.candidates.map((c, i) => {
      const evidenceRefs = c.evidence.map((e) => ({ ref: validateReference(snapshot, e.ref), whyItMatters: e.whyItMatters }));
      const hasVerified = evidenceRefs.some((e) => e.ref.verified);
      return {
        id: `c${i + 1}`,
        summary: c.summary,
        files: c.files.filter((f) => snapshot.files[f]),
        evidence: evidenceRefs,
        // A matching location supports investigation. It cannot establish a high-confidence diagnosis.
        confidence: hasVerified && c.confidence !== 'low' ? 'medium' : 'low',
        verifyBy: c.verifyBy,
        risks: c.risks
      };
    });
    const missing = [...data.missingEvidence];
    if (candidates.some((c) => c.evidence.some((e) => !e.ref.verified))) missing.push('Some citations from the AI did not match the retrieved files and are marked unverified.');
    return {
      ...base,
      mode: 'ai',
      aiStatus: { state: 'used', model: meta.model },
      reportedBehavior: data.reportedBehavior,
      observedFacts: [...rep.facts, ...data.observedFacts],
      candidates,
      missingEvidence: missing,
      nextInvestigation: data.nextInvestigation,
      aiMeta: meta
    };
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    if (err.code === 'AI_INVALID_RESPONSE') return heuristic({ state: 'invalid_output', message: err.message });
    if (err.code === 'AI_UNAVAILABLE' || err.code === 'AI_RATE_LIMITED') return heuristic({ state: 'unavailable', message: err.message });
    if (err.code === 'AI_NOT_CONFIGURED') return heuristic({ state: 'not_configured', message: err.message });
    throw err;
  }
}
