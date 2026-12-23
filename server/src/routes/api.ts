import { Router, type Request } from 'express';
import type { AppDeps } from '../app.js';
import { AppError } from '../lib/errors.js';
import { Semaphore } from '../lib/concurrency.js';
import { parseGithubRepoUrl } from '../lib/repoUrl.js';
import { asyncHandler, heavyLimiter } from '../middleware/index.js';
import {
  AnalyzeRequest,
  ChatRequest,
  ContributionRequest,
  DiagnoseRequest,
  ExplainRequest,
  PatchRequest,
  VerifyRequest
} from '../schemas/index.js';
import { notConfiguredReason, toAiStatus } from '../services/ai/status.js';
import { answerQuestionWithAi, explainFileWithAi, generateOverviewNarrative, retrieveForQuestion, type AiContext } from '../services/ai/tasks.js';
import { buildSnapshot } from '../services/analysis/analyze.js';
import { buildFileFacts, getFile } from '../services/analysis/fileFacts.js';
import { buildGraph } from '../services/analysis/graph.js';
import { buildGuide } from '../services/analysis/guide.js';
import { buildFactsOverview } from '../services/analysis/overview.js';
import { buildDraft } from '../services/contributions/draft.js';
import { polishDraft } from '../services/contributions/polish.js';
import { diagnose } from '../services/diagnosis/diagnose.js';
import { runEvaluation } from '../services/evaluation/evaluate.js';
import { FIXTURE_NAME, FIXTURE_OWNER } from '../services/github/fixtureProvider.js';
import { aiPatch, referencePatch, toPatchView } from '../services/patch/patchService.js';
import { reproduceBaseline } from '../services/verification/reproduce.js';
import { contentBinding, verifyPatch } from '../services/verification/verify.js';
import type { Workspace } from '../store.js';

export const API_VERSION = '0.1.0';

/** Sample report offered for the demo fixture. It describes the real, documented bug in the fixture. */
const DEMO_BUG = {
  description: 'After I mark a task as completed it looks done, but when I refresh the page the task is shown as not completed again.',
  expected: 'A completed task should still be completed after reloading the app.',
  error: ''
};

function excerpt(text: string, max = 1400): string {
  return text.length > max ? `${text.slice(0, max)}\n…` : text;
}

export function createApiRouter(deps: AppDeps): Router {
  const { config, store } = deps;
  const router = Router();
  const heavy = heavyLimiter(config.heavyRateLimitPerMinute);
  /** Only one verification run at a time; further requests queue briefly, then are refused. */
  const runGate = new Semaphore(1, 3);

  const aiCtx = (): AiContext | null => (deps.ai.configured ? { ai: deps.ai, config } : null);
  const aiInfo = () => (deps.ai.configured ? { configured: true as const, model: deps.ai.model } : { configured: false as const, model: null, reason: notConfiguredReason(config) });

  function workspaceView(ws: Workspace) {
    const s = ws.snapshot;
    return {
      id: ws.id,
      createdAt: ws.createdAt,
      fromCache: ws.fromCache,
      source: s.source,
      sourceLabel: s.source === 'fixture' ? 'Bundled demo fixture (not a live GitHub repository)' : 'Live GitHub repository',
      repo: s.repo,
      ref: s.ref,
      commitSha: s.commitSha,
      fetchedAt: s.fetchedAt,
      limits: s.limits,
      facts: ws.facts,
      guide: ws.guide,
      narrative: ws.narrative,
      ai: aiInfo(),
      execution: { fixtureTestsEnabled: s.source === 'fixture' && config.allowFixtureExecution, liveCodeExecution: false as const },
      demo: s.source === 'fixture' ? { bugReport: DEMO_BUG, referencePatchAvailable: true } : null
    };
  }

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      version: API_VERSION,
      time: new Date().toISOString(),
      ai: aiInfo(),
      github: { authenticated: Boolean(config.githubToken) },
      execution: { fixtureTestsEnabled: config.allowFixtureExecution, liveCodeExecution: false },
      workspaces: store.size()
    });
  });

  router.get(
    '/ai/models',
    heavy,
    asyncHandler(async (_req, res) => {
      if (!deps.ai.listModels) throw new AppError('AI_NOT_CONFIGURED', 'The AI provider cannot list models.');
      res.json({ models: await deps.ai.listModels(), selected: deps.ai.model });
    })
  );

  router.get(
    '/evaluation',
    heavy,
    asyncHandler(async (_req, res) => {
      const release = await runGate.acquire();
      if (!release) throw new AppError('BUSY', 'The server is busy running another verification.', { hint: 'Try again in a few seconds.' });
      try {
        res.json(await runEvaluation({ config, runner: deps.runner, includeExecution: config.allowFixtureExecution, aiConfigured: deps.ai.configured }));
      } finally {
        release();
      }
    })
  );

  /* ---------------- Analysis ---------------- */

  router.post(
    '/repositories/analyze',
    heavy,
    asyncHandler(async (req, res) => {
      const body = AnalyzeRequest.parse(req.body);
      let provider = deps.fixture;
      let owner = FIXTURE_OWNER;
      let name = FIXTURE_NAME;
      if (!body.demo) {
        // The raw string is validated and then discarded: only owner/name rebuilt from validated parts reach GitHub.
        const parsed = parseGithubRepoUrl(body.url);
        provider = deps.github;
        owner = parsed.owner;
        name = parsed.name;
      }

      const release = await deps.analyzeGate.acquire();
      if (!release) throw new AppError('BUSY', 'The server is busy analysing other repositories.', { hint: 'Try again in a few seconds.' });
      try {
        // Errors from GitHub propagate as-is. A failed live fetch never falls back to fixture or cached data.
        const { snapshot, fromCache } = await buildSnapshot(provider, owner, name, config);
        const facts = buildFactsOverview(snapshot);
        const guide = buildGuide(snapshot, facts);

        let narrative: Workspace['narrative'];
        const ctx = aiCtx();
        if (!ctx) narrative = { status: 'not_configured', message: notConfiguredReason(config) };
        else {
          try {
            const { data, meta } = await generateOverviewNarrative(ctx, snapshot, facts);
            narrative = { status: 'used', data, meta };
          } catch (err) {
            const status = toAiStatus(err);
            if (!status) throw err;
            narrative = { status: status.state, message: status.message };
          }
        }
        const ws = store.create({ snapshot, facts, guide, narrative, fromCache });
        res.status(201).json(workspaceView(ws));
      } finally {
        release();
      }
    })
  );

  const workspaceOf = (req: Request) => store.get(String(req.params.id));

  router.get('/repositories/:id', (req, res) => {
    res.json(workspaceView(workspaceOf(req)));
  });

  router.get('/repositories/:id/files', (req, res) => {
    const ws = workspaceOf(req);
    const s = ws.snapshot;
    res.json({
      tree: s.tree.map((e) => ({ ...e, analyzed: e.type === 'file' ? Boolean(s.files[e.path]) : undefined, kind: s.files[e.path]?.kind, language: s.files[e.path]?.language })),
      notes: s.limits.notes,
      truncated: s.limits.treeTruncated
    });
  });

  router.get('/repositories/:id/graph', (req, res) => {
    res.json(buildGraph(workspaceOf(req).snapshot));
  });

  router.get('/repositories/:id/file', (req, res) => {
    const ws = workspaceOf(req);
    const file = getFile(ws.snapshot, req.query.path);
    res.json({ path: file.path, language: file.language, kind: file.kind, size: file.size, lineCount: file.lineCount, content: file.content });
  });

  /* ---------------- File explanation ---------------- */

  router.post(
    '/repositories/:id/explain',
    heavy,
    asyncHandler(async (req, res) => {
      const ws = workspaceOf(req);
      const { path } = ExplainRequest.parse(req.body);
      const file = getFile(ws.snapshot, path);
      const facts = buildFileFacts(ws.snapshot, file);
      const ctx = aiCtx();
      if (!ctx) return res.json({ path: file.path, facts, explanation: null, ai: { state: 'not_configured', message: notConfiguredReason(config) } });
      try {
        const { data, meta } = await explainFileWithAi(ctx, ws.snapshot, file, facts);
        res.json({ path: file.path, facts, explanation: data, ai: { state: 'used', model: meta.model, latencyMs: meta.latencyMs } });
      } catch (err) {
        const status = toAiStatus(err);
        if (!status) throw err;
        res.json({ path: file.path, facts, explanation: null, ai: status });
      }
    })
  );

  /* ---------------- Ask the Repo ---------------- */

  router.post(
    '/repositories/:id/chat',
    heavy,
    asyncHandler(async (req, res) => {
      const ws = workspaceOf(req);
      const body = ChatRequest.parse(req.body);
      const hits = retrieveForQuestion(ws.snapshot, ws.facts, body.question);
      const retrieved = hits.map((h) => ({ path: h.path, startLine: h.startLine, endLine: h.endLine, score: Math.round(h.score * 100) / 100, reasons: h.reasons, excerpt: excerpt(h.text) }));

      // No evidence: do not call the model at all. Say so and suggest what to try.
      if (hits.length === 0) {
        return res.json({
          answer: {
            answer: 'I could not find any code or documentation in the analysed snapshot that relates to this question.',
            basis: 'unverified',
            references: [],
            insufficientEvidence: true,
            suggestedNext: ['Use names that appear in the code (file, function or component names).', 'Browse the file explorer or the repository map and ask about a specific file.']
          },
          ai: { state: 'not_called', message: 'No evidence was retrieved, so the model was not called.' },
          retrieved
        });
      }
      const ctx = aiCtx();
      if (!ctx) return res.json({ answer: null, ai: { state: 'not_configured', message: notConfiguredReason(config) }, retrieved });
      try {
        const { data, meta } = await answerQuestionWithAi(ctx, ws.snapshot, body.question, hits, body.history ?? []);
        res.json({ answer: data, ai: { state: 'used', model: meta.model, latencyMs: meta.latencyMs }, retrieved });
      } catch (err) {
        const status = toAiStatus(err);
        if (!status) throw err;
        res.json({ answer: null, ai: status, retrieved });
      }
    })
  );

  /* ---------------- Diagnose ---------------- */

  router.post(
    '/repositories/:id/diagnose',
    heavy,
    asyncHandler(async (req, res) => {
      const ws = workspaceOf(req);
      const body = DiagnoseRequest.parse(req.body);
      let reproduction = null;
      if (body.runReproduction) {
        const release = await runGate.acquire();
        if (!release) throw new AppError('BUSY', 'The server is busy running another verification.', { hint: 'Try again in a few seconds.' });
        try {
          reproduction = await reproduceBaseline(ws.snapshot, { config, runner: deps.runner });
        } finally {
          release();
        }
      }
      const record = await diagnose(ws.snapshot, { description: body.description, expected: body.expected, error: body.error }, reproduction, {
        ai: aiCtx(),
        notConfiguredReason: notConfiguredReason(config)
      });
      store.addDiagnosis(ws, record);
      res.status(201).json(record);
    })
  );

  /* ---------------- Patch ---------------- */

  router.post(
    '/repositories/:id/patch',
    heavy,
    asyncHandler(async (req, res) => {
      const ws = workspaceOf(req);
      const body = PatchRequest.parse(req.body);
      let record;
      if (body.source === 'reference') {
        record = await referencePatch(ws.snapshot, config);
      } else {
        const ctx = aiCtx();
        if (!ctx) throw new AppError('AI_NOT_CONFIGURED', notConfiguredReason(config), { hint: 'Set GROQ_API_KEY and GROQ_MODEL, or use the reference patch in the demo workspace.' });
        const diagnosisRecord = body.diagnosisId ? ws.diagnoses.get(body.diagnosisId) : [...ws.diagnoses.values()].at(-1);
        if (!diagnosisRecord) throw new AppError('DIAGNOSIS_NOT_FOUND', 'Run a diagnosis before generating a patch.', { hint: 'Describe the problem in the Diagnose step first.' });
        record = await aiPatch(ctx, ws.snapshot, diagnosisRecord);
      }
      store.addPatch(ws, record);
      res.status(201).json(toPatchView(record));
    })
  );

  /* ---------------- Verify ---------------- */

  router.post(
    '/repositories/:id/verify',
    heavy,
    asyncHandler(async (req, res) => {
      const ws = workspaceOf(req);
      const body = VerifyRequest.parse(req.body);
      const patch = ws.patches.get(body.patchId);
      if (!patch) throw new AppError('PATCH_NOT_FOUND', 'That patch was not found in this analysis.', { hint: 'Propose a patch first.' });
      const release = await runGate.acquire();
      if (!release) throw new AppError('BUSY', 'The server is busy running another verification.', { hint: 'Try again in a few seconds.' });
      try {
        const result = await verifyPatch(ws.snapshot, patch, body.execute, { config, runner: deps.runner });
        store.addVerification(ws, result);
        res.status(201).json(result);
      } finally {
        release();
      }
    })
  );

  /* ---------------- Contribution draft ---------------- */

  router.post(
    '/repositories/:id/contribution-draft',
    heavy,
    asyncHandler(async (req, res) => {
      const ws = workspaceOf(req);
      const body = ContributionRequest.parse(req.body);

      let patch = body.patchId ? ws.patches.get(body.patchId) : [...ws.patches.values()].at(-1);
      if (body.patchId && !patch) throw new AppError('PATCH_NOT_FOUND', 'That patch was not found in this analysis.');
      if (body.kind === 'issue' && !body.patchId) patch = undefined; // an issue does not need a patch unless one is named
      const binding = patch ? contentBinding(ws.snapshot, patch) : undefined;
      const verification = body.verificationId
        ? ws.verifications.get(body.verificationId)
        : patch
          ? [...ws.verifications.values()].filter((v) => v.patchId === patch!.id && v.contentBinding === binding).at(-1)
          : undefined;
      if (verification && verification.patchId !== patch?.id) throw new AppError('INVALID_REQUEST', 'Verification belongs to a different patch.');
      if (verification && verification.contentBinding !== binding) throw new AppError('INVALID_REQUEST', 'Verification refers to different snapshot or patch contents.');
      if (body.verificationId && !verification) throw new AppError('INVALID_REQUEST', 'That verification result was not found in this analysis.');
      const diagnosisRecord = (patch?.diagnosisId ? ws.diagnoses.get(patch.diagnosisId) : undefined) ?? [...ws.diagnoses.values()].at(-1);

      let polish;
      let polishNote: string | undefined;
      const ctx = body.polish ? aiCtx() : null;
      if (body.polish && !ctx) polishNote = notConfiguredReason(config);
      if (ctx) {
        try {
          polish = (await polishDraft(ctx, ws.snapshot, body.kind, diagnosisRecord, patch)).data;
        } catch (err) {
          const status = toAiStatus(err);
          if (!status) throw err;
          polishNote = status.message;
        }
      }
      const draft = buildDraft({ kind: body.kind, snapshot: ws.snapshot, diagnosis: diagnosisRecord, patch, verification, polish });
      if (polishNote) draft.warnings.push(`AI wording was not applied: ${polishNote}`);
      res.status(201).json(draft);
    })
  );

  return router;
}
