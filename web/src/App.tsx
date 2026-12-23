import { Bug, CheckCircle2, CircleDashed, Compass, FileCode2, FlaskConical, GitPullRequest, LayoutDashboard, ListChecks, MessageSquare, Moon, Network, ShieldCheck, Sun, Wrench, XCircle, AlertTriangle, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { AskRepo } from './components/AskRepo';
import { ContributionPanel } from './components/ContributionPanel';
import { DemoPanel } from './components/DemoPanel';
import { DiagnosePanel } from './components/Diagnose';
import { FileExplorer } from './components/FileExplorer';
import { Overview } from './components/Overview';
import { PatchPanel } from './components/PatchPanel';
import { RepositoryGraph } from './components/RepositoryGraph';
import { RepositoryInput } from './components/RepositoryInput';
import { StartHere } from './components/StartHere';
import { Badge, Button, Spinner } from './components/ui';
import { VerificationPanel } from './components/VerificationPanel';
import { StoreProvider, useStore, type Tab } from './lib/state';

type StepState = 'done' | 'ready' | 'pending' | 'failed' | 'partial';
const STATE_TEXT: Record<StepState, string> = { done: 'Done', ready: 'Available', pending: 'Not started', failed: 'Failed', partial: 'Incomplete' };

function StateIcon({ s }: { s: StepState }) {
  const c = 'h-4 w-4 shrink-0';
  if (s === 'done') return <CheckCircle2 className={`${c} text-ok`} aria-hidden />;
  if (s === 'failed') return <XCircle className={`${c} text-bad`} aria-hidden />;
  if (s === 'partial') return <AlertTriangle className={`${c} text-warn`} aria-hidden />;
  return <CircleDashed className={`${c} text-muted`} aria-hidden />;
}

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { const t = localStorage.getItem('repopilot-theme'); if (t === 'dark' || t === 'light') return t; } catch { /* storage unavailable */ }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('repopilot-theme', theme); } catch { /* ignore */ }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))] as const;
}

function Shell() {
  const s = useStore();
  const [theme, toggleTheme] = useTheme();
  const ws = s.analysis.data;

  const v = s.verification.data?.status;
  const steps: Array<{ id: Tab; label: string; icon: ReactNode; state: StepState; group: 'understand' | 'act' | 'demo' }> = ws ? [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" aria-hidden />, state: 'done', group: 'understand' },
    { id: 'start', label: 'Start Here', icon: <Compass className="h-4 w-4" aria-hidden />, state: ws.guide.length && ws.guide.every((g) => s.guideDone[g.id]) ? 'done' : ws.guide.length ? 'ready' : 'pending', group: 'understand' },
    { id: 'map', label: 'Repository Map', icon: <Network className="h-4 w-4" aria-hidden />, state: 'ready', group: 'understand' },
    { id: 'files', label: 'File Explorer', icon: <FileCode2 className="h-4 w-4" aria-hidden />, state: 'ready', group: 'understand' },
    { id: 'ask', label: 'Ask the Repo', icon: <MessageSquare className="h-4 w-4" aria-hidden />, state: s.chat.some((c) => c.state === 'done') ? 'done' : 'ready', group: 'understand' },
    { id: 'diagnose', label: 'Diagnose', icon: <Bug className="h-4 w-4" aria-hidden />, state: s.diagnosis.status === 'ready' ? 'done' : s.diagnosis.status === 'error' ? 'failed' : 'pending', group: 'act' },
    { id: 'patch', label: 'Proposed Patch', icon: <Wrench className="h-4 w-4" aria-hidden />, state: s.patch.status === 'ready' ? 'done' : s.patch.status === 'error' ? 'failed' : 'pending', group: 'act' },
    { id: 'verify', label: 'Verification', icon: <ShieldCheck className="h-4 w-4" aria-hidden />, state: v === 'tests_passed' ? 'done' : v === 'tests_failed' || v === 'static_failed' || s.verification.status === 'error' ? 'failed' : v ? 'partial' : 'pending', group: 'act' },
    { id: 'contribute', label: 'Contribution Draft', icon: <GitPullRequest className="h-4 w-4" aria-hidden />, state: s.draft.status === 'ready' ? 'done' : s.draft.status === 'error' ? 'failed' : 'pending', group: 'act' },
    ...(ws.demo ? [{ id: 'demo' as const, label: 'Demo & Evaluation', icon: <FlaskConical className="h-4 w-4" aria-hidden />, state: 'ready' as const, group: 'demo' as const }] : [])
  ] : [];

  const title = steps.find((x) => x.id === s.tab)?.label ?? '';
  const content: Record<Tab, ReactNode> = {
    overview: <Overview />, start: <StartHere />, map: <RepositoryGraph />, files: <FileExplorer />, ask: <AskRepo />,
    diagnose: <DiagnosePanel />, patch: <PatchPanel />, verify: <VerificationPanel />, contribute: <ContributionPanel />, demo: <DemoPanel />
  };

  return (
    <div className="flex min-h-full flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-1 focus:text-accent-ink">Skip to content</a>
      <header className="flex items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex items-center gap-2 font-semibold"><ListChecks className="h-5 w-5 text-accent" aria-hidden /> RepoPilot</span>
          {ws && <Badge tone={ws.source === 'fixture' ? 'accent' : 'ok'}>{ws.source === 'fixture' ? 'Demo fixture' : 'Live GitHub'}</Badge>}
          {ws && <span className="hidden truncate font-mono text-xs text-muted sm:inline">{ws.repo.fullName}</span>}
        </div>
        <div className="flex items-center gap-2">
          {ws && <Button variant="ghost" onClick={s.closeWorkspace} title="Close this repository and start over"><X className="h-4 w-4" aria-hidden /> Change repository</Button>}
          <Button variant="ghost" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}</Button>
        </div>
      </header>

      {!ws ? (
        <main id="main" className="flex-1">
          {s.analysis.status === 'loading' ? <div className="mx-auto max-w-2xl p-10"><Spinner label="Retrieving and analyzing the repository" /></div> : <RepositoryInput />}
        </main>
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
          <nav aria-label="Workflow" className="relative w-full min-w-0 max-w-full shrink-0 overflow-hidden border-b border-line bg-panel md:w-60 md:overflow-visible md:border-b-0 md:border-r">
            <p className="hidden px-4 pt-3 text-xs text-muted md:block">Understand → Locate → Diagnose → Propose → Verify → Review → Contribute</p>
            <ul className="flex w-full gap-1 overflow-x-auto p-2 md:flex-col md:overflow-visible">
              {steps.map((st, i) => (
                <li key={st.id} className="shrink-0">
                  {(i === 0 || steps[i - 1]!.group !== st.group) && <p className="hidden px-2 pb-1 pt-3 text-xs uppercase tracking-wide text-muted md:block">{{ understand: 'Understand', act: 'Act with evidence', demo: 'Demo' }[st.group]}</p>}
                  <button type="button" onClick={() => s.setTab(st.id)} aria-current={s.tab === st.id ? 'page' : undefined} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-raised ${s.tab === st.id ? 'bg-raised font-semibold' : ''}`}>
                    {st.icon}<span className="flex-1 whitespace-nowrap">{st.label}</span><StateIcon s={st.state} /><span className="sr-only">{STATE_TEXT[st.state]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <main id="main" className="min-w-0 flex-1 overflow-auto p-4 md:p-6">
            <h2 className="mb-4 text-xl font-semibold">{title}</h2>
            {s.analysis.status === 'loading' ? <Spinner label="Analyzing" /> : content[s.tab]}
          </main>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return <StoreProvider><Shell /></StoreProvider>;
}
