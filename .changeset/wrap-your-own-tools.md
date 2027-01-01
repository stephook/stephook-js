---
'@stephook/sdk': minor
---

`stephook.wrap` goes around the tools your chatbot already has. Your product team then writes their descriptions in StepHook, and your functions stay in your code. On a server it comes from the new entry point `@stephook/sdk/server`, and on a page from the `stephook` you already have, in the npm package.

`stephook.init` on a page now returns a promise. It settles once what your product team published has loaded, and never rejects. Nothing has to await it. If your linter asks for it, write `void stephook.init(…)`.
