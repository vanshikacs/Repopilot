import { randomUUID } from 'node:crypto';
import { AppError } from './lib/errors.js';
import type { FactsOverview } from './services/analysis/overview.js';
import type { GuideStep } from './services/analysis/guide.js';
import type { OverviewNarrative } from './services/ai/tasks.js';
import type { AiMeta } from './services/ai/structured.js';
import type { DiagnosisRecord } from './services/diagnosis/diagnose.js';
import type { PatchRecord } from './services/patch/patchService.js';
import type { VerificationResult } from './services/verification/verify.js';
import type { Snapshot } from './types.js';

export interface Workspace {
  id: string;
  createdAt: string;
  lastAccess: number;
  fromCache: boolean;
  snapshot: Snapshot;
  facts: FactsOverview;
  guide: GuideStep[];
  narrative: { status: 'used'; data: OverviewNarrative; meta: AiMeta } | { status: 'not_configured' | 'unavailable' | 'invalid_output'; message: string };
  diagnoses: Map<string, DiagnosisRecord>;
  patches: Map<string, PatchRecord>;
  verifications: Map<string, VerificationResult>;
}

const PER_WORKSPACE_CAP = 25;

function boundedSet<V>(map: Map<string, V>, key: string, value: V): void {
  map.set(key, value);
  while (map.size > PER_WORKSPACE_CAP) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/**
 * In-memory workspace store. Every analysis gets its own id and its own diagnosis/patch/verification maps,
 * so results from one repository can never be returned for another. State is lost on restart (documented).
 */
export class WorkspaceStore {
  private readonly items = new Map<string, Workspace>();
  constructor(private readonly maxWorkspaces: number, private readonly ttlMs: number) {}

  create(init: Pick<Workspace, 'snapshot' | 'facts' | 'guide' | 'narrative' | 'fromCache'>): Workspace {
    this.sweep();
    const ws: Workspace = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      lastAccess: Date.now(),
      ...init,
      diagnoses: new Map(),
      patches: new Map(),
      verifications: new Map()
    };
    this.items.set(ws.id, ws);
    while (this.items.size > this.maxWorkspaces) {
      const oldest = [...this.items.values()].sort((a, b) => a.lastAccess - b.lastAccess)[0];
      if (!oldest) break;
      this.items.delete(oldest.id);
    }
    return ws;
  }

  get(id: string): Workspace {
    this.sweep();
    const ws = /^[0-9a-f-]{36}$/.test(id) ? this.items.get(id) : undefined;
    if (!ws) throw new AppError('ANALYSIS_NOT_FOUND', 'This analysis was not found. It may have expired or the server restarted.', { hint: 'Analyze the repository again.' });
    ws.lastAccess = Date.now();
    return ws;
  }

  addDiagnosis(ws: Workspace, d: DiagnosisRecord): void { boundedSet(ws.diagnoses, d.id, d); }
  addPatch(ws: Workspace, p: PatchRecord): void { boundedSet(ws.patches, p.id, p); }
  addVerification(ws: Workspace, v: VerificationResult): void { boundedSet(ws.verifications, v.id, v); }

  size(): number { return this.items.size; }

  private sweep(): void {
    const now = Date.now();
    for (const [id, ws] of this.items) if (now - ws.lastAccess > this.ttlMs) this.items.delete(id);
  }
}
