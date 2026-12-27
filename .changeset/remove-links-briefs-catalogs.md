---
'@stephook/protocol': minor
'@stephook/sdk': minor
'@stephook/cli': minor
'stephook': minor
---

Links to journeys, briefs and catalogs are gone. A journey is a tool: your own chatbot gets it from `stephook.tools()`, and agents in the browser get it over WebMCP where your product team turns that on.

- **Format:** `expose` takes `webmcp` only, a `choose` step has no `from`, and settings have no `links`. `renderBrief`, `checkBrief` and the brief and catalog schemas are removed. The SDK ignores all of these in a bundle made before.
- **SDK:** `@stephook/sdk/server` and `openJourneyLink` are removed. A `choose` step still matches an option by its `data-stephook-id`. A page with `#sh.journey=…` in its address opens as any other page.
- **One way to run a journey:** `stephook.journey(id).perform()` is removed. Use the tools of `stephook.tools()` in your own code, and `runJourney` from `@stephook/sdk/testing` in tests.
- **CLI:** `stephook brief`, `dev --host`, `drafts --kind`, the `llms_txt` tool and the `link-` and `llms-` checks are removed. A new check, `secret-field`, fails a journey that takes a password, payment detail or one-time code.

To upgrade, remove the route that serves your briefs and `briefPrefix` from `stephook.config.ts`.
