# Next.js, App Router

A Next.js app with two routes: a home page and `/book`, a form to book a visit. It uses
`@stephook/sdk/browser` from npm, started once in a client component, `app/stephook.tsx`, which the
root layout renders. The layout stays mounted as the visitor moves between routes, so the SDK
starts once and stays.

The app holds **no journey**. Developers own the `data-stephook-key` markers in
`app/book/book-visit.tsx`. Journeys are written in the StepHook dashboard and served in the site
bundle: set `NEXT_PUBLIC_STEPHOOK_SITE_KEY` and the SDK loads them. For the tests, the journey is a
fixture, `fixtures/book-visit.json`, that only the tests load.

`@stephook/sdk/server` has no helper for a Next route yet, so this example has no server code.

## Run it

```sh
pnpm --filter @stephook/example-next dev     # http://localhost:5303
pnpm --filter @stephook/example-next build
```

## Test it

```sh
pnpm --filter @stephook/sdk build
pnpm --filter @stephook/example-next test
STEPHOOK_BROWSER=firefox pnpm --filter @stephook/example-next test   # or webkit
```

No model key and no network call to StepHook. The tests build the app with
`NEXT_PUBLIC_STEPHOOK_TEST=true`, which also sets `window.stephook` so the Playwright helper in
`@stephook/sdk/testing` can listen to it. They cover:

- **A link.** The journey's URL with the arguments after the `#` fills the React form and stops at the first button, Review. A link never presses a button: the test presses Review, then the site's own confirm button.
- **WebMCP.** With `expose: ['webmcp']`, the visitor moves from the home page to `/book` with the
  app's own link. An agent's call then fills the real form, gets `waiting_for_confirmation`, and
  gets the finished run once the person has confirmed. The SDK loads the official WebMCP polyfill
  where the browser has no WebMCP.
