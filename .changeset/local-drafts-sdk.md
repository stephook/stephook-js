---
'@stephook/sdk': minor
---

A page on your own machine runs local drafts with no site key: the SDK asks `stephook dev` for them. A page anywhere else is unchanged.

- A journey from StepHook, or from `stephook dev`, now wins over one with the same id passed to `init`.
- The dev overlay says each step in a plain sentence, and copies what went wrong for your coding agent.
- `serveLocalBundle` finds your drafts or what you pulled by itself, and `runJourney` reads the confirmations from the same file, so neither needs a path.
- `runJourney` takes `confirm: 'stop'`, which ends the run at the first confirmation.
