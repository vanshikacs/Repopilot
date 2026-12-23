import { ContributionPolishSchema } from '../../schemas/index.js';
import type { Snapshot } from '../../types.js';
import { repoHeader, SAFETY_PREAMBLE } from '../ai/prompts.js';
import { runStructured } from '../ai/structured.js';
import type { AiContext } from '../ai/tasks.js';
import type { DiagnosisRecord } from '../diagnosis/diagnose.js';
import type { PatchRecord } from '../patch/patchService.js';

/**
 * Optional AI wording for a draft's title/summary/motivation. The model never sees or controls the
 * "Testing performed" section: that is built deterministically from the recorded verification result.
 */
export async function polishDraft(ctx: AiContext, snapshot: Snapshot, kind: 'issue' | 'pull_request', diagnosis?: DiagnosisRecord, patch?: PatchRecord) {
  const user = `${repoHeader(snapshot)}

Kind: ${kind === 'issue' ? 'GitHub issue' : 'GitHub pull request'}
Reported problem: ${diagnosis?.report.description ?? 'n/a'}
Expected behaviour: ${diagnosis?.report.expected ?? 'n/a'}
Leading hypothesis: ${diagnosis?.candidates[0]?.summary ?? 'n/a'}
Patch summary: ${patch?.summary ?? 'no patch'}
Root cause hypothesis: ${patch?.rootCauseHypothesis ?? 'n/a'}

Write a concise, factual title, summary and motivation. Do NOT claim tests passed or were run. Do NOT mention verification at all.
Reply with JSON: {"title": string, "summary": string, "motivation": string}`;
  return runStructured({ ai: ctx.ai, system: SAFETY_PREAMBLE, user, schema: ContributionPolishSchema, maxTokens: 700, maxAttempts: 2 });
}
