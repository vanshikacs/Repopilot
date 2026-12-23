# Limitations
- Live repositories: static analysis only; no builds, installs or tests are run.
- Only the bundled fixture can have tests executed, so "tests passed (executed)" appears only for it. For live repos the best status is "static checks only".
- Limits on files/bytes per repo; truncated trees are reported in the UI and API (`limits`, `notes`).
- Import graph: relative imports for JS/TS/Python-like files; aliases, dynamic requires and other languages are listed as unresolved, not guessed.
- AI quality depends on the chosen Groq model; Groq paths verified with mocks, not live calls (no key in the build environment).
- Live GitHub retrieval: implemented with Octokit and unit-tested with a fake provider; a real call was attempted but BLOCKED by environment (token rejected, anonymous rate limit).
- In-memory storage; restarts drop workspaces.
- Retrieval is lexical (BM25 + heuristics), no embeddings.
