export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'INVALID_REPOSITORY_URL'
  | 'REPOSITORY_NOT_FOUND'
  | 'REPOSITORY_EMPTY'
  | 'GITHUB_RATE_LIMITED'
  | 'GITHUB_UNAVAILABLE'
  | 'GITHUB_ACCESS_DENIED'
  | 'ANALYSIS_NOT_FOUND'
  | 'FILE_NOT_FOUND'
  | 'AI_NOT_CONFIGURED'
  | 'AI_UNAVAILABLE'
  | 'AI_RATE_LIMITED'
  | 'AI_INVALID_RESPONSE'
  | 'PATCH_INVALID'
  | 'PATCH_NOT_FOUND'
  | 'DIAGNOSIS_NOT_FOUND'
  | 'REFERENCE_PATCH_UNAVAILABLE'
  | 'TOO_MANY_REQUESTS'
  | 'BUSY'
  | 'ROUTE_NOT_FOUND'
  | 'INTERNAL';

const STATUS: Record<ErrorCode, number> = {
  INVALID_REQUEST: 400,
  INVALID_REPOSITORY_URL: 400,
  REPOSITORY_NOT_FOUND: 404,
  REPOSITORY_EMPTY: 422,
  GITHUB_RATE_LIMITED: 429,
  GITHUB_UNAVAILABLE: 502,
  GITHUB_ACCESS_DENIED: 403,
  ANALYSIS_NOT_FOUND: 404,
  FILE_NOT_FOUND: 404,
  AI_NOT_CONFIGURED: 503,
  AI_UNAVAILABLE: 502,
  AI_RATE_LIMITED: 429,
  AI_INVALID_RESPONSE: 502,
  PATCH_INVALID: 422,
  PATCH_NOT_FOUND: 404,
  DIAGNOSIS_NOT_FOUND: 404,
  REFERENCE_PATCH_UNAVAILABLE: 409,
  TOO_MANY_REQUESTS: 429,
  BUSY: 503,
  ROUTE_NOT_FOUND: 404,
  INTERNAL: 500
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly hint?: string;
  readonly details?: unknown;
  constructor(code: ErrorCode, message: string, opts: { hint?: string; details?: unknown } = {}) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS[code];
    this.hint = opts.hint;
    this.details = opts.details;
  }
}

export interface ErrorBody {
  error: { code: ErrorCode; message: string; hint?: string; details?: unknown; requestId: string };
}

export function toErrorBody(err: AppError, requestId: string): ErrorBody {
  return { error: { code: err.code, message: err.message, hint: err.hint, details: err.details, requestId } };
}

/** Remove anything that looks like a secret from text before it is logged or returned. */
export function redact(text: string): string {
  return text
    .replace(/gsk_[A-Za-z0-9]{10,}/g, 'gsk_[REDACTED]')
    .replace(/gh[pousr]_[A-Za-z0-9]{20,}/g, 'gh_[REDACTED]')
    .replace(/github_pat_[A-Za-z0-9_]{20,}/g, 'github_pat_[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{10,}/gi, 'Bearer [REDACTED]');
}
