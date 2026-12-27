---
title: Run drafts on your own page
description: Let your page on localhost run the journeys you are trying, or the ones you pulled, before anyone publishes them.
sidebar:
  order: 4
---

```sh
npx stephook dev
```

Lets a page on your own machine run your journeys. Keep it running beside your app. It
serves one of two things, at `http://localhost:4319/bundle.json`:

- With no site linked, the [drafts you saved on this machine](/cli/drafts/).
- With a site linked, what [`stephook pull`](/cli/sign-in/#pull-journeys) copied. Pull with
  `--drafts` first to try the draft your product team is working on.

You can start it before there is anything to serve. It waits, and a page shows each draft once it is
saved and the page is loaded again. To serve another file, pass `--file`; to use another port, pass
`--port`.

Your page finds it by itself, with or without a site key: on `localhost`, a name under
`.localhost`, `127.0.0.1` or `[::1]`, the SDK asks this server first and, if it answers, asks
StepHook for nothing. If the server isn't running, a page with a site key loads your site's signed
bundle, and a page without one has only the journeys in its own code. To use another port, point the
SDK at it with `debug` on:
`stephook.init({ bundleUrl: 'http://localhost:4747/bundle.json', debug: import.meta.env.DEV })`.
The SDK reads `bundleUrl` only with `debug` on, so keep `debug` to development builds.
On a script-tag page, set `data-bundle-url` and `data-debug` on the tag instead.

The SDK reads a local file only on a page on your machine. Anywhere else it ignores it. Nobody signs
a local file, so nothing else may use it:

- The server answers on `127.0.0.1` only, so nothing on your network can reach it.
- It lets only pages on `localhost`, `*.localhost`, `127.0.0.1` and `[::1]` read the file.
- It reads the file again for each request, so a new draft or a new pull shows on your page's next
  load.
- Your page sends no events to StepHook. They stay in the browser, where `stephook.on('event', …)`
  hears them. If the file names an `ingest` address on your own machine, a page with a site key
  sends them there; any other address in a local file is ignored.

It writes no file and makes no request to StepHook. Press Ctrl+C to stop it.
