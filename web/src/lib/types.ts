export type Basis = 'confirmed' | 'inferred' | 'unverified';
export interface Ref { path: string; startLine?: number; endLine?: number; verified: boolean }
export interface FactRef { path: string; startLine?: number; endLine?: number }
export interface AiInfo { configured: boolean; model: string | null; reason?: string }
export type AiStatus = { state: 'used'; model?: string; latencyMs?: number } | { state: 'not_configured' | 'unavailable' | 'invalid_output' | 'not_called'; message: string };

export interface Claim { text: string; basis: Basis; refs: Ref[] }
export interface Narrative {
  status: 'used' | 'not_configured' | 'unavailable' | 'invalid_output';
  message?: string;
  data?: { purpose: string; problem: string; architecture: string; beginnerFocus: string[]; claims: Claim[] };
}
export interface Facts {
  stack: { languages: Array<{ name: string; files: number }>; frameworks: Array<{ name: string; basis: Basis; ref: FactRef }>; packageManagers: string[] };
  entryPoints: Array<{ path: string; basis: Basis; reason: string; ref: FactRef }>;
  keyDependencies: Array<{ name: string; version?: string; section: string; ref: FactRef }>;
  commands: Array<{ name: string; command: string; source: FactRef; note: string }>;
  directories: Array<{ path: string; files: number }>;
  readme: { path: string; excerpt: string; truncated: boolean } | null;
  stats: { filesInTree: number; filesAnalyzed: number; importEdgesResolved: number; importEdgesUnresolved: number };
  limitations: string[];
}
export interface GuideStep { id: string; title: string; why: string; files: FactRef[]; lookFor: string[]; explanation: string; basis: Basis; nextStepId: string | null }
export interface RepoMeta { owner: string; name: string; fullName: string; url: string; description: string | null; defaultBranch: string; language: string | null; stars: number | null; visibility: 'public' | 'private' | 'unknown' }
export interface Workspace {
  id: string; createdAt: string; fromCache: boolean; source: 'live' | 'fixture'; sourceLabel: string;
  repo: RepoMeta; ref: string; commitSha: string | null; fetchedAt: string;
  limits: { notes: string[]; filesFetched: number; totalFilesInTree: number; treeTruncated: boolean };
  facts: Facts; guide: GuideStep[]; narrative: Narrative; ai: AiInfo;
  execution: { fixtureTestsEnabled: boolean; liveCodeExecution: false };
  demo: { bugReport: { description: string; expected: string; error: string }; referencePatchAvailable: boolean } | null;
}
export interface TreeItem { path: string; type: 'file' | 'dir'; size?: number; analyzed?: boolean; kind?: string; language?: string }
export interface GraphNode { id: string; type: 'directory' | 'file'; label: string; path: string; kind?: string; language?: string; analyzed: boolean; externalImports: string[]; unresolvedImports: string[] }
export interface GraphEdge { id: string; source: string; target: string; type: 'contains' | 'imports' }
export interface Graph { nodes: GraphNode[]; edges: GraphEdge[]; stats: { directories: number; files: number; containsEdges: number; importEdges: number; unresolvedImports: number; truncated: boolean }; notes: string[] }
export interface FileContent { path: string; language: string; kind: string; size: number; lineCount: number; content: string }
export interface FileFacts { path: string; language: string; kind: string; lineCount: number; symbols: Array<{ name: string; kind?: string; line: number }>; imports: Array<{ specifier: string; to: string | null; status: string }>; importedBy: string[]; relatedTests: string[]; importsSupported: boolean }
export interface FileExplanation { responsibility: string; explanation: string; inputsOutputs: string; relationships: string; keyParts: Array<{ name: string; description: string; line?: number }>; limitations: string[]; refs: Ref[] }
export interface ExplainResponse { path: string; facts: FileFacts; explanation: FileExplanation | null; ai: AiStatus }
export interface Retrieved { path: string; startLine: number; endLine: number; score: number; reasons: string[]; excerpt: string }
export interface ChatAnswer { answer: string; basis: Basis; references: Ref[]; insufficientEvidence: boolean; suggestedNext: string[] }
export interface ChatResponse { answer: ChatAnswer | null; ai: AiStatus; retrieved: Retrieved[] }
export interface TestFailure { name: string; message?: string; location?: { path: string; line: number } }
export interface RunResult { label: string; command: string; exitCode: number | null; timedOut: boolean; durationMs: number; tests: { total: number; pass: number; fail: number }; failures: TestFailure[]; outputExcerpt: string; outputTruncated: boolean }
export type Reproduction = { available: true; run: RunResult } | { available: false; reason: string };
export interface Candidate { id: string; summary: string; files: string[]; evidence: Array<{ ref: Ref; whyItMatters: string }>; confidence: 'high' | 'medium' | 'low'; verifyBy: string; risks: string }
export interface Diagnosis {
  id: string; mode: 'ai' | 'heuristic'; aiStatus: AiStatus;
  reportedBehavior: { expected: string; actual: string; reproduction: string };
  observedFacts: string[]; reproduction: Reproduction | null; candidates: Candidate[]; missingEvidence: string[]; nextInvestigation: string;
  retrieved: Array<{ path: string; startLine: number; endLine: number; score: number; reasons: string[] }>;
}
export interface DiffCheck { id: string; label: string; status: 'pass' | 'fail'; detail: string }
export interface Patch {
  id: string; origin: 'ai' | 'reference'; originLabel: string; summary: string; rootCauseHypothesis: string;
  changes: Array<{ path: string; description: string }>; diff: string; files: Array<{ path: string; status: string; additions: number; deletions: number }>;
  additions: number; deletions: number; whyItMightWork: string; testsToRun: string[]; regressions: string[];
  validation: { ok: boolean; checks: DiffCheck[]; problems: string[] }; hunkHeadersNormalised: boolean; status: 'proposed';
}
export type VerificationStatus = 'not_checked' | 'static_failed' | 'static_passed' | 'tests_passed' | 'tests_failed' | 'incomplete' | 'unavailable';
export interface Verification {
  id: string; patchId: string; status: VerificationStatus; summary: string; ranAt: string; limitations: string[];
  staticChecks: Array<{ id: string; label: string; status: 'pass' | 'fail' | 'skip'; detail: string }>;
  testPlan: { commands: string[]; relatedTests: string[]; notes: string[] };
  execution: { available: boolean; requested: boolean; reason?: string; trust?: string; baseline?: RunResult; patched?: RunResult; fixDemonstrated?: boolean };
}
export interface Draft { kind: 'issue' | 'pull_request'; title: string; body: string; verificationLabel: string; warnings: string[]; aiPolished: boolean }
export interface EvalReport { ranAt: string; target: string; cases: Array<{ id: string; category: string; description: string; expected: string; observed: string; status: 'pass' | 'fail' | 'skipped'; durationMs: number }>; summary: { total: number; pass: number; fail: number; skipped: number }; notes: string[] }
export interface Health { status: string; version: string; ai: AiInfo; github: { authenticated: boolean }; execution: { fixtureTestsEnabled: boolean; liveCodeExecution: boolean } }
