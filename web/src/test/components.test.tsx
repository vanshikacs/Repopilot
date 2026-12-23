import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RepositoryInput } from '../components/RepositoryInput';
import { AiNotice, ErrorState, EvidenceRef } from '../components/ui';
import { ApiError } from '../lib/api';
import { StoreProvider, useStore } from '../lib/state';

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const HEALTH = { ai: { configured: false, model: null }, github: { authenticated: false } };
const ws = (id: string, label: string) => ({ id, source: 'live', sourceLabel: label, repo: { owner: 'a', name: id }, demo: null });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => vi.unstubAllGlobals());

describe('RepositoryInput', () => {
  it('shows a validation error and does not call the server for a bad URL', async () => {
    fetchMock.mockImplementation(() => json(HEALTH));
    render(<StoreProvider><RepositoryInput /></StoreProvider>);
    await userEvent.type(screen.getByLabelText(/repository url/i), 'https://gitlab.com/a/b');
    await userEvent.click(screen.getByRole('button', { name: /analyze/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/github\.com/);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/analyze'))).toBe(false);
  });
  it('reports server health honestly (AI not configured)', async () => {
    fetchMock.mockImplementation(() => json(HEALTH));
    render(<StoreProvider><RepositoryInput /></StoreProvider>);
    expect(await screen.findByText('AI not configured')).toBeInTheDocument();
  });
  it('says so when the backend is unreachable', async () => {
    fetchMock.mockRejectedValue(new TypeError('failed'));
    render(<StoreProvider><RepositoryInput /></StoreProvider>);
    expect(await screen.findByText(/Server unreachable/)).toBeInTheDocument();
  });
  it('shows a loading state, then the server error with its hint and a retry', async () => {
    let analyzeCall = 0;
    fetchMock.mockImplementation((u: string) => {
      if (String(u).includes('/health')) return json(HEALTH);
      analyzeCall++;
      return json({ error: { code: 'REPO_NOT_FOUND', message: 'Repository not found.', hint: 'Check the spelling.' } }, 404);
    });
    render(<StoreProvider><RepositoryInput /></StoreProvider>);
    await userEvent.type(screen.getByLabelText(/repository url/i), 'https://github.com/a/b');
    await userEvent.click(screen.getByRole('button', { name: /analyze/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Repository not found.');
    expect(alert).toHaveTextContent('Check the spelling.');
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(analyzeCall).toBe(2));
  });
});

describe('shared UI', () => {
  it('ErrorState shows code, request id and patch problems', () => {
    render(<ErrorState title="Bad patch" error={new ApiError('PATCH_INVALID', 'Patch rejected.', 'Regenerate it.', 'req1', { problems: ['hunk 1 does not apply'] })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('PATCH_INVALID · request req1');
    expect(screen.getByText('hunk 1 does not apply')).toBeInTheDocument();
  });
  it('AiNotice renders nothing when AI was used and explains otherwise', () => {
    const { container, rerender } = render(<AiNotice status={{ state: 'used' }} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<AiNotice status={{ state: 'invalid_output', message: 'Model returned bad JSON.' }} />);
    expect(screen.getByRole('status')).toHaveTextContent(/AI output rejected/);
  });
  function Probe() { const s = useStore(); return <div data-testid="tab">{s.tab}:{s.openFile?.path ?? '-'}</div>; }
  it('EvidenceRef: verified refs open the file; unverified refs are marked and not clickable', async () => {
    render(<StoreProvider><Probe /><EvidenceRef r={{ path: 'src/a.js', startLine: 3, verified: true }} /><EvidenceRef r={{ path: 'ghost.js', verified: false }} /></StoreProvider>);
    expect(screen.getByText(/ghost\.js/).closest('span')).toHaveTextContent('(unverified)');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button'));
    expect(screen.getByTestId('tab')).toHaveTextContent('files:src/a.js');
  });
});

describe('store', () => {
  function Harness() {
    const s = useStore();
    return (
      <div>
        <button onClick={() => void s.analyze({ url: 'https://github.com/a/one' })}>one</button>
        <button onClick={() => void s.analyze({ url: 'https://github.com/a/two' })}>two</button>
        <button onClick={() => s.showFile('x.js')}>open</button>
        <button onClick={() => s.closeWorkspace()}>close</button>
        <span data-testid="who">{s.analysis.status}:{s.analysis.data?.sourceLabel ?? '-'}:{s.openFile?.path ?? '-'}</span>
      </div>
    );
  }
  it('drops a slow stale response when a newer analysis finishes first, and clears results on repo change', async () => {
    const resolvers: Array<() => void> = [];
    fetchMock.mockImplementation((u: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)); const which = body.url.endsWith('one') ? ws('one', 'ONE') : ws('two', 'TWO');
      return new Promise<Response>((resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        resolvers.push(() => resolve(new Response(JSON.stringify(which), { status: 200 })));
      });
    });
    render(<StoreProvider><Harness /></StoreProvider>);
    await userEvent.click(screen.getByText('one'));
    await userEvent.click(screen.getByText('two'));
    resolvers.forEach((r) => r());
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('ready:TWO'));
    await userEvent.click(screen.getByText('open'));
    expect(screen.getByTestId('who')).toHaveTextContent('x.js');
    await userEvent.click(screen.getByText('close'));
    expect(screen.getByTestId('who')).toHaveTextContent('idle:-:-');
  });
});
