---
title: Work offline, and what production needs
description: What runs without an account in development and CI, and what production needs.
sidebar:
  order: 6
---

import { Code } from '@astrojs/starlight/components';
import forwardEvents from '../../../samples/forward-events.ts?raw';

Everything works without an account in development and in CI. Production needs a site key from the
free developer tier.

## Without a key

With no site key and no local bundle, the SDK makes no network request and saves nothing in the
browser. [Data collected](/security/data/) says the same. The pieces below work then, and in your
tests and CI:

- The observer, which follows a journey on the page whoever acts.
- `perform`, which runs a journey from code, in a test.
- The WebMCP adapter, which offers a journey to agents as a tool.
- Links that open your page with a journey filled in.
- The dev overlay.
- `stephook check`.
- Your tests, with the Playwright helper.

Journeys, catalogs and briefs come from a local file. [`stephook dev`](/cli/dev/) serves the file
`stephook pull` wrote, or any file you pass with `--file`, on your own machine only. Only `pull`
needs an account; a bundle file you already have needs none.

- With a site key, a page on `localhost` asks that server first and your site's signed bundle only
  if it isn't running. You change no code.
- With no site key, point the SDK at the server and turn `debug` on:
  `stephook.init({ bundleUrl: 'http://localhost:4319/bundle.json', debug: true })`.

Anywhere other than your own machine, the SDK ignores a local file.

## Pulled files for tests and CI

`stephook pull` fetches the bundle you published, so a test or a CI job runs against what
production runs. Don't commit the pulled files. Pull them again for each run.

## In production

A site key tells the SDK where to fetch your site bundle: your journeys and their settings, signed
by StepHook. The SDK saves the last good one in the browser, so your journeys keep working when
StepHook can't be reached. StepHook is the only production source:
journeys come from StepHook, and `brief()` on your server serves your briefs from StepHook. There is
no production mode without an account. The developer tier is free: [`stephook login`](/cli/sign-in/)
creates the account, your first site and its site key in one command, and
[Your first journey](/get-started/first-journey/) walks through it. The SDK's requests with a key
are listed in [Data collected](/security/data/).

## Send the events to your own analytics

Subscribe with `stephook.on`. The handler gets every event the SDK emits for a journey.

<Code code={forwardEvents} lang="ts" title="forward-events.ts" />

The events are the same ones StepHook receives, so your analytics and StepHook's results agree.
