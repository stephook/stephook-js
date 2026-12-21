---
'@stephook/sdk': minor
---

A local bundle can name an `ingest` address on the same machine, such as `http://127.0.0.1:3031/v1/events`.
A page with a site key then sends its events there, as a published page sends them to StepHook, so a
test can cover the whole way from the page to event ingest. Any other address in a local bundle is
ignored, as before: nobody signed it.
