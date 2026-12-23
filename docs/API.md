# API
Base: `/api`. Request bodies are Zod-validated; unknown fields rejected where noted. Errors: `{ "error": { "code", "message", "hint?", "requestId", "details?" } }`.

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | /health | – | status, AI config (no secrets), GitHub auth flag, execution flags |
| GET | /ai/models | – | models from provider, or not-configured reason |
| GET | /evaluation | – | real evaluation report (retrieval, citations, patch, injection, verification) |
| POST | /repositories/analyze | `{url}` or `{demo:true}` | workspace (facts, guide, narrative, limits, ai status) |
| GET | /repositories/:id | – | workspace |
| GET | /repositories/:id/files | – | tree |
| GET | /repositories/:id/graph | – | nodes, contains/imports edges, stats |
| GET | /repositories/:id/file | `?path=` | file content (path-validated) |
| POST | /repositories/:id/explain | `{path}` | facts + AI explanation or null with status |
| POST | /repositories/:id/chat | `{question,history}` | answer (or null) + retrieved evidence |
| POST | /repositories/:id/diagnose | `{description,expected?,error?,runReproduction?}` | ranked candidates with evidence, reproduction run (fixture only) |
| POST | /repositories/:id/patch | `{source:'ai'\|'reference',diagnosisId?}` | validated unified diff (not applied) |
| POST | /repositories/:id/verify | `{patchId,execute}` | honest verification status, before/after runs |
| POST | /repositories/:id/contribution-draft | `{kind:'issue'\|'pull_request',patchId?,verificationId?,polish?}` | editable draft text |

Codes: `INVALID_REQUEST`, `INVALID_REPOSITORY_URL`, `REPOSITORY_NOT_FOUND`, `REPOSITORY_EMPTY`, `GITHUB_RATE_LIMITED`, `GITHUB_ACCESS_DENIED`, `GITHUB_UNAVAILABLE`, `ANALYSIS_NOT_FOUND`, `FILE_NOT_FOUND`, `DIAGNOSIS_NOT_FOUND`, `PATCH_NOT_FOUND`, `PATCH_INVALID`, `REFERENCE_PATCH_UNAVAILABLE`, `TOO_MANY_REQUESTS`, `ROUTE_NOT_FOUND`.
