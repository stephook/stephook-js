# Vite, no framework

A Vite app with one form, "Book a visit". It uses `@stephook/sdk/browser` from npm and calls
`stephook.init()` once, in `src/main.ts`.

The app holds **no journey**. Developers own the `data-stephook-key` markers in `index.html`.
Journeys are written in the StepHook dashboard and served in the site bundle: pass your
`siteKey` (`VITE_STEPHOOK_SITE_KEY` here) and the SDK loads them. For the tests, the journey is a
fixture, `fixtures/book-visit.json`, that only the tests load.

## Run it

```sh
pnpm --filter @stephook/example-vite dev     # http://localhost:5302
pnpm --filter @stephook/example-vite build
```

## Test it

```sh
pnpm --filter @stephook/sdk build
pnpm --filter @stephook/example-vite test
STEPHOOK_BROWSER=firefox pnpm --filter @stephook/example-vite test   # or webkit
```

No model key and no network call to StepHook. The tests build the app with `--mode test`, which
also sets `window.stephook` so the Playwright helper in `@stephook/sdk/testing` can listen to it.
They cover:

- **A link.** The journey's URL with the arguments after the `#` fills the form and stops at the first button, Review. A link never presses a button: the test presses Review, then the site's own confirm button.
- **WebMCP.** With `expose: ['webmcp']`, an agent's call fills the real form, gets
  `waiting_for_confirmation`, and gets the finished run once the person has confirmed. The SDK
  loads the official WebMCP polyfill where the browser has no WebMCP.
