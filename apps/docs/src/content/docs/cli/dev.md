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

It writes no file. With local drafts, or a file you name with `--file`, it makes no request to
StepHook.

## With more than one project

Every project's `stephook dev` answers at the same address, and only one can run at a time. A page with a site
key runs only its own site's journeys. If the server running is another project's, the page leaves its journeys
alone and loads your site's published ones instead. The [dev overlay](/cli/dev-overlay/) and the
console name the project. Stop that server, and run `npx stephook dev` in the page's own project.

- **The site's other environment counts as the same site.** A page with your staging key runs what you
  pulled for production.
- **A page with no site key takes what is served,** because it has no site to compare. The overlay names the
  project.
- **Drafts of a project with no linked site** don't run on a page that has a key. Run
  [`npx stephook link`](/cli/sign-in/) in that project first.
- **A file you name with `--file`, or an address you set with `bundleUrl`,** runs on any page.

## Whether there is something newer

What you pulled stays as it was until you pull again. While the [dev overlay](/cli/dev-overlay/) is
open on your page, the dev server asks StepHook whether the draft or the release you pulled is still
the newest, and the overlay says so. It asks when the page loads or you open the overlay, at most
once a minute, with the sign-in from `stephook login` or `STEPHOOK_TOKEN`. Your page never waits for
it, and never sees the sign-in.

It never pulls by itself. Signed out or offline, or with a token that may not read drafts, everything
else works and the overlay says nothing about newer drafts.

Press Ctrl+C to stop the server.
