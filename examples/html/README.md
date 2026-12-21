# Plain HTML with the script tag

A page with one form, "Book a visit", and no build step. It loads StepHook with the script tag
from jsDelivr, with a Subresource Integrity hash, so the browser runs only the file you checked.

The page holds **no journey**. Developers own the `data-stephook-key` markers in `index.html`.
Journeys are written in the StepHook dashboard and served in the site bundle. For the tests, the
journey is a fixture, `fixtures/book-visit.json`, that only the tests load.

## Run it

```sh
pnpm --filter @stephook/example-html start   # http://127.0.0.1:5301
```

`serve.mjs` fills in the tag's `VERSION` and `HASH` from the SDK build in this repository. For your
own page, take the version you chose and its hash:

```sh
curl -s https://cdn.jsdelivr.net/npm/@stephook/sdk@VERSION/dist/browser.global.js \
  | openssl dgst -sha384 -binary | openssl base64 -A
```

Add `data-site-key="sk_live_…"` to the tag to load your site's journeys from StepHook.

## Test it

```sh
pnpm --filter @stephook/sdk build
pnpm --filter @stephook/example-html test
STEPHOOK_BROWSER=firefox pnpm --filter @stephook/example-html test   # or webkit
```

No model key and no network call to StepHook. The tests serve the CDN files from this repository,
so the browser still checks the hash. They cover:

- **A link.** The journey's URL with the arguments after the `#` fills the form and stops at the
  first button, Review. A link never presses a button: the test presses Review, then the site's
  own confirm button.
- **WebMCP.** With `expose: ['webmcp']`, an agent's call fills the real form, gets
  `waiting_for_confirmation`, and gets the finished run once the person has confirmed. The page
  loads the official WebMCP polyfill tag first, which the script tag leaves out to stay small.
- **The hash.** A script that doesn't match is refused.
