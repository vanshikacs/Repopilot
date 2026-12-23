import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from './api';
import type { ChatResponse, Diagnosis, Draft, Patch, Verification, Workspace } from './types';

export type Tab = 'overview' | 'start' | 'map' | 'files' | 'ask' | 'diagnose' | 'patch' | 'verify' | 'contribute' | 'demo';

export interface Async<T> { status: 'idle' | 'loading' | 'ready' | 'error'; data?: T; error?: ApiError }
const idle = <T,>(): Async<T> => ({ status: 'idle' });

export interface ChatItem { id: number; question: string; state: 'loading' | 'done' | 'error'; response?: ChatResponse; error?: ApiError }
export interface DiagnoseForm { description: string; expected: string; error: string; runReproduction: boolean }

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError('UNEXPECTED', e instanceof Error ? e.message : 'Something unexpected happened.');
}

interface Store {
  analysis: Async<Workspace>;
  tab: Tab;
  setTab: (t: Tab) => void;
  openFile: { path: string; line?: number; endLine?: number } | null;
  showFile: (path: string, line?: number, endLine?: number) => void;
  guideDone: Record<string, boolean>;
  toggleGuide: (id: string) => void;
  analyze: (input: { url: string } | { demo: true }) => Promise<void>;
  closeWorkspace: () => void;
  chat: ChatItem[];
  ask: (q: string) => Promise<void>;
  form: DiagnoseForm;
  setForm: (f: DiagnoseForm) => void;
  diagnosis: Async<Diagnosis>;
  runDiagnosis: () => Promise<void>;
  patch: Async<Patch>;
  proposePatch: (source: 'ai' | 'reference') => Promise<void>;
  verification: Async<Verification>;
  runVerification: (execute: boolean) => Promise<void>;
  draft: Async<Draft>;
  makeDraft: (kind: 'issue' | 'pull_request', polish: boolean) => Promise<void>;
}

const Ctx = createContext<Store | null>(null);
export const useStore = (): Store => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside <StoreProvider>');
  return s;
};

const EMPTY_FORM: DiagnoseForm = { description: '', expected: '', error: '', runReproduction: true };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [analysis, setAnalysis] = useState<Async<Workspace>>(idle());
  const [tab, setTab] = useState<Tab>('overview');
  const [openFile, setOpenFile] = useState<Store['openFile']>(null);
  const [guideDone, setGuideDone] = useState<Record<string, boolean>>({});
  const [chat, setChat] = useState<ChatItem[]>([]);
  const [form, setForm] = useState<DiagnoseForm>(EMPTY_FORM);
  const [diagnosis, setDiagnosis] = useState<Async<Diagnosis>>(idle());
  const [patch, setPatch] = useState<Async<Patch>>(idle());
  const [verification, setVerification] = useState<Async<Verification>>(idle());
  const [draft, setDraft] = useState<Async<Draft>>(idle());

  // epoch changes whenever the repository changes: late responses for a previous repository are dropped.
  const epoch = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const chatId = useRef(0);
  const wsId = analysis.data?.id;

  const clearResults = () => {
    setOpenFile(null); setGuideDone({}); setChat([]); setForm(EMPTY_FORM);
    setDiagnosis(idle()); setPatch(idle()); setVerification(idle()); setDraft(idle());
  };

  const analyze = useCallback(async (input: { url: string } | { demo: true }) => {
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    const mine = ++epoch.current;
    clearResults(); // never show the previous repository's results under a new one
    setTab('overview');
    setAnalysis({ status: 'loading' });
    try {
      const ws = await api.analyze(input, ctrl.signal);
      if (mine !== epoch.current) return;
      setAnalysis({ status: 'ready', data: ws });
      if (ws.demo) setForm({ description: ws.demo.bugReport.description, expected: ws.demo.bugReport.expected, error: '', runReproduction: true });
    } catch (e) {
      if ((e as Error).name === 'AbortError' || mine !== epoch.current) return;
      setAnalysis({ status: 'error', error: toApiError(e) });
    }
  }, []);

  const closeWorkspace = useCallback(() => {
    controller.current?.abort();
    epoch.current++;
    clearResults();
    setAnalysis(idle());
  }, []);

  const showFile = useCallback((path: string, line?: number, endLine?: number) => {
    setOpenFile({ path, line, endLine });
    setTab('files');
  }, []);

  const guarded = <T,>(set: (a: Async<T>) => void, fn: () => Promise<T>) => async () => {
    const mine = epoch.current;
    set({ status: 'loading' });
    try {
      const data = await fn();
      if (mine === epoch.current) set({ status: 'ready', data });
    } catch (e) {
      if (mine === epoch.current && (e as Error).name !== 'AbortError') set({ status: 'error', error: toApiError(e) });
    }
  };

  const ask = useCallback(async (question: string) => {
    if (!wsId) return;
    const mine = epoch.current;
    const id = ++chatId.current;
    const history = chat.filter((c) => c.state === 'done' && c.response?.answer).slice(-3).flatMap((c) => [
      { role: 'user' as const, content: c.question },
      { role: 'assistant' as const, content: c.response!.answer!.answer.slice(0, 1500) }
    ]);
    setChat((c) => [...c, { id, question, state: 'loading' }]);
    try {
      const response = await api.chat(wsId, question, history);
      if (mine === epoch.current) setChat((c) => c.map((x) => (x.id === id ? { ...x, state: 'done', response } : x)));
    } catch (e) {
      if (mine === epoch.current) setChat((c) => c.map((x) => (x.id === id ? { ...x, state: 'error', error: toApiError(e) } : x)));
    }
  }, [wsId, chat]);

  const runDiagnosis = useCallback(async () => {
    if (!wsId) return;
    // a new diagnosis invalidates anything derived from the old one
    setPatch(idle()); setVerification(idle()); setDraft(idle());
    await guarded(setDiagnosis, () => api.diagnose(wsId, { description: form.description, expected: form.expected || undefined, error: form.error || undefined, runReproduction: form.runReproduction }))();
  }, [wsId, form]);

  const proposePatch = useCallback(async (source: 'ai' | 'reference') => {
    if (!wsId) return;
    setVerification(idle()); setDraft(idle());
    setTab('patch');
    await guarded(setPatch, () => api.patch(wsId, { source, diagnosisId: diagnosis.data?.id }))();
  }, [wsId, diagnosis.data?.id]);

  const runVerification = useCallback(async (execute: boolean) => {
    if (!wsId || !patch.data) return;
    const patchId = patch.data.id;
    setDraft(idle());
    await guarded(setVerification, () => api.verify(wsId, { patchId, execute }))();
  }, [wsId, patch.data]);

  const makeDraft = useCallback(async (kind: 'issue' | 'pull_request', polish: boolean) => {
    if (!wsId) return;
    await guarded(setDraft, () => api.draft(wsId, { kind, patchId: patch.data?.id, verificationId: verification.data?.id, polish }))();
  }, [wsId, patch.data?.id, verification.data?.id]);

  const toggleGuide = useCallback((id: string) => setGuideDone((g) => ({ ...g, [id]: !g[id] })), []);

  const value = useMemo<Store>(() => ({
    analysis, tab, setTab, openFile, showFile, guideDone, toggleGuide, analyze, closeWorkspace, chat, ask, form, setForm,
    diagnosis, runDiagnosis, patch, proposePatch, verification, runVerification, draft, makeDraft
  }), [analysis, tab, openFile, showFile, guideDone, toggleGuide, analyze, closeWorkspace, chat, ask, form, diagnosis, runDiagnosis, patch, proposePatch, verification, runVerification, draft, makeDraft]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
