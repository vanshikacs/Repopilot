import { z } from 'zod';

/* ---------------- Requests ---------------- */

export const AnalyzeRequest = z
  .object({ url: z.string().max(200).optional(), demo: z.boolean().optional() })
  .strict()
  .refine((v) => Boolean(v.demo) !== Boolean(v.url), { message: 'Provide either a repository url or demo:true, not both.' });

export const ExplainRequest = z.object({ path: z.string().min(1).max(300) }).strict();

export const ChatRequest = z
  .object({
    question: z.string().trim().min(3).max(1000),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(2000) })).max(6).optional()
  })
  .strict();

export const DiagnoseRequest = z
  .object({
    description: z.string().trim().min(10).max(4000),
    expected: z.string().trim().max(1000).optional(),
    error: z.string().trim().max(4000).optional(),
    runReproduction: z.boolean().optional()
  })
  .strict();

export const PatchRequest = z
  .object({ diagnosisId: z.string().max(64).optional(), source: z.enum(['ai', 'reference']).default('ai') })
  .strict();

export const VerifyRequest = z.object({ patchId: z.string().min(1).max(64), execute: z.boolean().default(true) }).strict();

export const ContributionRequest = z
  .object({ kind: z.enum(['issue', 'pull_request']), patchId: z.string().max(64).optional(), verificationId: z.string().max(64).optional(), polish: z.boolean().default(false) })
  .strict();

/* ---------------- Model outputs (validated before reaching the client) ---------------- */

export const RefSchema = z.object({
  path: z.string().max(300),
  startLine: z.number().int().positive().optional(),
  endLine: z.number().int().positive().optional()
});
export type RefInput = z.infer<typeof RefSchema>;

export const BasisSchema = z.enum(['confirmed', 'inferred', 'unverified']);

export const ClaimSchema = z.object({ text: z.string().min(1).max(600), basis: BasisSchema, refs: z.array(RefSchema).max(6).default([]) });

export const OverviewNarrativeSchema = z.object({
  purpose: z.string().min(1).max(800),
  problem: z.string().min(1).max(800),
  architecture: z.string().min(1).max(1500),
  beginnerFocus: z.array(z.string().max(300)).max(6).default([]),
  claims: z.array(ClaimSchema).max(12).default([])
});

export const FileExplanationSchema = z.object({
  responsibility: z.string().min(1).max(600),
  explanation: z.string().min(1).max(2000),
  inputsOutputs: z.string().max(800).default(''),
  relationships: z.string().max(800).default(''),
  keyParts: z.array(z.object({ name: z.string().max(120), description: z.string().max(400), line: z.number().int().positive().optional() })).max(12).default([]),
  limitations: z.array(z.string().max(300)).max(6).default([]),
  refs: z.array(RefSchema).max(8).default([])
});

export const ChatAnswerSchema = z.object({
  answer: z.string().min(1).max(3000),
  basis: BasisSchema,
  references: z.array(RefSchema).max(8).default([]),
  insufficientEvidence: z.boolean().default(false),
  suggestedNext: z.array(z.string().max(300)).max(4).default([])
});

export const ConfidenceLabel = z.enum(['high', 'medium', 'low']);

export const DiagnosisModelSchema = z.object({
  reportedBehavior: z.object({ expected: z.string().max(800), actual: z.string().max(800), reproduction: z.string().max(1200) }),
  observedFacts: z.array(z.string().max(400)).max(10).default([]),
  candidates: z
    .array(
      z.object({
        summary: z.string().min(1).max(500),
        files: z.array(z.string().max(300)).max(6).default([]),
        evidence: z.array(z.object({ ref: RefSchema, whyItMatters: z.string().max(500) })).max(6).default([]),
        confidence: ConfidenceLabel,
        verifyBy: z.string().max(500),
        risks: z.string().max(500)
      })
    )
    .min(1)
    .max(4),
  missingEvidence: z.array(z.string().max(300)).max(6).default([]),
  nextInvestigation: z.string().max(500)
});

export const PatchModelSchema = z.object({
  summary: z.string().min(1).max(500),
  rootCauseHypothesis: z.string().min(1).max(800),
  changes: z.array(z.object({ path: z.string().max(300), description: z.string().max(400) })).min(1).max(6),
  diff: z.string().min(1).max(60_000),
  whyItMightWork: z.string().max(800).default(''),
  testsToRun: z.array(z.string().max(300)).max(8).default([]),
  regressions: z.array(z.string().max(300)).max(6).default([])
});

export const ContributionPolishSchema = z.object({
  title: z.string().min(1).max(160),
  summary: z.string().min(1).max(1200),
  motivation: z.string().max(1200).default('')
});

export type AnalyzeRequestT = z.infer<typeof AnalyzeRequest>;
