---
'@stephook/protocol': patch
'@stephook/sdk': patch
'stephook': patch
---

Fixes from the developer path review:

- `stephook link` treats one site with production and staging as one site: it links production
  without a prompt, asks "Which environment?" in a terminal, and lists each `name environment key`
  when it can't ask.
- `stephook doctor` warns about a placeholder site key such as `YOUR_SITE_KEY`, or a key other
  than the linked one, in your source; says "Nothing is broken; N things still to set up"; and is
  listed under "Set up".
- `stephook init` prints the exact script tag and SRI hash for the SDK release it knows, says the
  config is for the CLI only, and says a site with no server can leave briefs for later.
- `stephook dev` no longer tells you to change your code on the default port.
- The SDK warns on the console when the site key is not one, such as a placeholder.
- The dev overlay shows the journeys as soon as the bundle loads, and calls a link "link".
- `runJourney` and `openJourneyLink` find an SDK the page imported from npm: no
  `window.stephook` line in your app.
- The script tag reads `data-debug` and `data-bundle-url`.
- In debug mode, a link that does nothing says why on the console.
- MCP `pull_drafts` returns the file and its counts; `save_draft` no longer gives `"step":
  "undefined"`.
- A brief shows a field's pattern in a code span with its backslashes as written.
- Messages say "offered by link" instead of "exposed to url", and a bundle's missing field is
  "Missing "field"." as for a journey.
