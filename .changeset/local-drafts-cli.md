---
'@stephook/cli': minor
'stephook': minor
---

Try StepHook with no account.

- `stephook drafts` saves, reads and removes draft journeys and catalogs. With no site linked they are kept on your machine, in your home folder, never in your repository.
- `stephook try` runs a journey on your page on localhost, and says which step stopped it and what to do next.
- `stephook guide` and `stephook context` give a coding agent the steps, the journey format and the marker rules.
- `stephook link` uploads your drafts and your marker keys to the site, switched off, and stops before it changes anything if the site has something else under the same id.
- `stephook sites` lists your sites or adds one.
- Every command that a coding agent uses takes `--json`.
- Every tool of `stephook mcp` now runs one command and gives the same answer. New tools: `try`, `drafts` and `read_draft`.
- `stephook pull` keeps its copy in your home folder instead of `.stephook/bundle.json`. An old copy is still read. `--out <file>` writes it somewhere else.
