import type { Ref, VerificationStatus } from './types';

export const refLabel = (r: { path: string; startLine?: number; endLine?: number }) =>
  r.startLine ? `${r.path}:${r.startLine}${r.endLine && r.endLine !== r.startLine ? `-${r.endLine}` : ''}` : r.path;

export const STATUS_LABEL: Record<VerificationStatus, string> = {
  not_checked: 'Not checked',
  static_failed: 'Static checks failed',
  static_passed: 'Static checks passed — tests NOT run',
  tests_passed: 'Tests passed (executed)',
  tests_failed: 'Tests failed (executed)',
  incomplete: 'Verification incomplete',
  unavailable: 'Verification unavailable'
};

export const BASIS_LABEL = { confirmed: 'Confirmed by source', inferred: 'Inferred', unverified: 'Not yet verified' } as const;

export function unverifiedCount(refs: Ref[]): number {
  return refs.filter((r) => !r.verified).length;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
