---
'@stephook/protocol': minor
'@stephook/sdk': minor
---

Two fixes from the December security review, so that whoever can change what StepHook's CDN serves can't undo a stop. A signed bundle now carries `expiresAt`, the time it is signed until: the SDK uses no signed bundle past that time or without one, fetched or saved, and a page left open past it runs no journey until a new bundle arrives. An expired bundle is reported as `rollback`. A local bundle needs no `expiresAt`. StepHook's global flag, `flags.json`, is now signed as a bundle is, with keys of its own, and has a `version` that only goes up: the SDK ignores a flag file nobody signed and one older than the last it saw, and keeps the answer it had.
