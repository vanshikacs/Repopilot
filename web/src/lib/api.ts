import type { ChatResponse, Diagnosis, Draft, EvalReport, ExplainResponse, FileContent, Graph, Health, Patch, TreeItem, Verification, Workspace } from './types';

export const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  constructor(public code: string, message: string, public hint?: string, public requestId?: string, public details?: unknown, public status = 0) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init: RequestInit & { signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(
      'BACKEND_UNREACHABLE',
      'Could not reach the RepoPilot server.',
      API_BASE ? `Check that the server is running and that CORS_ORIGINS on the server includes this site's origin. API: ${API_BASE}` : 'Start the server (npm run dev) or set VITE_API_URL to its address.'
    );
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    const e = (body as { error?: { code?: string; message?: string; hint?: string; requestId?: string; details?: unknown } } | null)?.error;
    throw new ApiError(e?.code ?? 'HTTP_ERROR', e?.message ?? `The server returned HTTP ${res.status}.`, e?.hint, e?.requestId, e?.details, res.status);
  }
  return body as T;
}

const post = <T>(path: string, data: unknown, signal?: AbortSignal) => request<T>(path, { method: 'POST', body: JSON.stringify(data), signal });
const R = (id: string) => `/api/repositories/${id}`;

export const api = {
  health: (signal?: AbortSignal) => request<Health>('/api/health', { signal }),
  analyze: (input: { url: string } | { demo: true }, signal?: AbortSignal) => post<Workspace>('/api/repositories/analyze', input, signal),
  files: (id: string, signal?: AbortSignal) => request<{ tree: TreeItem[]; notes: string[]; truncated: boolean }>(`${R(id)}/files`, { signal }),
  graph: (id: string, signal?: AbortSignal) => request<Graph>(`${R(id)}/graph`, { signal }),
  file: (id: string, path: string, signal?: AbortSignal) => request<FileContent>(`${R(id)}/file?path=${encodeURIComponent(path)}`, { signal }),
  explain: (id: string, path: string, signal?: AbortSignal) => post<ExplainResponse>(`${R(id)}/explain`, { path }, signal),
  chat: (id: string, question: string, history: Array<{ role: 'user' | 'assistant'; content: string }>, signal?: AbortSignal) => post<ChatResponse>(`${R(id)}/chat`, { question, history }, signal),
  diagnose: (id: string, body: { description: string; expected?: string; error?: string; runReproduction?: boolean }, signal?: AbortSignal) => post<Diagnosis>(`${R(id)}/diagnose`, body, signal),
  patch: (id: string, body: { source: 'ai' | 'reference'; diagnosisId?: string }, signal?: AbortSignal) => post<Patch>(`${R(id)}/patch`, body, signal),
  verify: (id: string, body: { patchId: string; execute: boolean }, signal?: AbortSignal) => post<Verification>(`${R(id)}/verify`, body, signal),
  draft: (id: string, body: { kind: 'issue' | 'pull_request'; patchId?: string; verificationId?: string; polish?: boolean }, signal?: AbortSignal) => post<Draft>(`${R(id)}/contribution-draft`, body, signal),
  evaluation: (signal?: AbortSignal) => request<EvalReport>('/api/evaluation', { signal })
};
