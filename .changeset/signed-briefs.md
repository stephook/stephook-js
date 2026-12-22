---
'@stephook/sdk': minor
---

`brief()` from `@stephook/sdk/server` now serves only what StepHook signed (from the December security review). It fetches the site's signed bundle in place of a brief's text, checks its signatures, site key, the time it is signed for and its version as a page does, and writes the brief from it with `renderBrief`. A bundle that fails a check is ignored, and the last good one is used until its time is over. Links go to the host the request came to when the site lists it, and to the site's first host otherwise. It needs a runtime with Web Crypto. An `endpoint` on your own machine, as `stephook dev` has, still serves a brief's text unsigned; any other endpoint must serve a signed bundle. New option `publicKeys`, for tests.
