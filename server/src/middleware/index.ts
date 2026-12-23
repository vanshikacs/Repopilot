import { randomUUID } from 'node:crypto';
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { AppError, redact, toErrorBody } from '../lib/errors.js';

declare module 'express-serve-static-core' {
  interface Request {
    requestId: string;
  }
}

export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.header('x-request-id');
  req.requestId = incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('x-request-id', req.requestId);
  next();
};

/** Structured access log. Records method, route, status and timing only: never bodies, queries or headers. */
export const accessLog = (enabled: boolean): RequestHandler => (req, res, next) => {
  if (!enabled) return next();
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    console.log(JSON.stringify({ t: new Date().toISOString(), id: req.requestId, method: req.method, path: req.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id'), status: res.statusCode, ms: Math.round(ms) }));
  });
  next();
};

const limiterHandler: RequestHandler = (_req, _res, next) =>
  next(new AppError('TOO_MANY_REQUESTS', 'Too many requests. Please slow down.', { hint: 'Wait a minute and try again.' }));

export const globalLimiter = (limit: number) => rateLimit({ windowMs: 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false, handler: limiterHandler });
/** Stricter limiter for endpoints that hit GitHub, the AI provider or spawn processes. */
export const heavyLimiter = (limit: number) => rateLimit({ windowMs: 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false, handler: limiterHandler });

export const asyncHandler = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next: NextFunction) => {
  fn(req, res).catch(next);
};

export const notFound: RequestHandler = (_req, _res, next) => next(new AppError('ROUTE_NOT_FOUND', 'Route not found.'));

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let appError: AppError;
  if (err instanceof AppError) appError = err;
  else if (err instanceof ZodError) {
    appError = new AppError('INVALID_REQUEST', 'The request was not valid.', {
      details: err.issues.slice(0, 8).map((i) => ({ path: i.path.join('.'), message: i.message }))
    });
  } else if ((err as { type?: string })?.type === 'entity.too.large') appError = new AppError('INVALID_REQUEST', 'The request body is too large.');
  else if ((err as { type?: string })?.type === 'entity.parse.failed') appError = new AppError('INVALID_REQUEST', 'The request body is not valid JSON.');
  else {
    // Unknown failure: log a redacted summary server-side, never return internals to the client.
    console.error(JSON.stringify({ id: req.requestId, level: 'error', message: redact(String((err as Error)?.message ?? err)).slice(0, 300) }));
    appError = new AppError('INTERNAL', 'Something went wrong on the server.', { hint: `Quote request id ${req.requestId} when reporting this.` });
  }
  res.status(appError.status).json(toErrorBody(appError, req.requestId));
};
