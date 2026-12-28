---
title: Work without an account
description: What runs with no account and no network on your machine and in tests, and what a site in StepHook adds.
sidebar:
  order: 6
---

import { Code } from '@astrojs/starlight/components';
import forwardEvents from '../../../samples/forward-events.ts?raw';

You need no account to try StepHook. Write a journey, or let your coding agent write it, run it on
your own page and test it, all on your machine. [Drafts on your machine](/cli/drafts/) shows how.

Use local drafts to try StepHook and to test. For production, publish from StepHook.

## With no site key

With no site key, the SDK asks StepHook for nothing, sends nothing and saves nothing in the browser.
[Data collected](/security/data/) says the same. On a page on your own machine it makes one request, to
[`stephook dev`](/cli/dev/) on the same machine, for your drafts. These work then:

- The observer, which follows a journey on the page whoever acts.
- [`stephook.tools()`](/sdk/chatbot/), which gives your own chatbot the page's tools.
- The WebMCP adapter, which offers a journey to agents as a tool.
- The [dev overlay](/cli/dev-overlay/).
- `stephook drafts`, `try`, `check` and `dev`.
- Your tests, with [the Playwright helper](/sdk/testing/).

Anywhere other than your own machine, the SDK ignores a local file, because nobody signed it.

## Offline, with a site

Once a site is linked, your journeys are in StepHook. [`stephook pull`](/cli/sign-in/#pull-journeys)
copies them to your machine, and from then on `check`, `dev`, `try` and your tests need no network. A
test or a CI job then runs against what production runs. Pull again for each run.

## In production

Visitors get the journeys your product team publishes from StepHook. A site there is what lets the
team:

- change a journey, or the words agents read, without a release;
- try a change on a test site first, go back to an earlier version, and stop a journey at once;
- see which runs reach their goal and where the others stop.

A site key tells the SDK where to fetch your site bundle: your journeys and their settings, signed by
StepHook. The SDK saves the last good one in the browser, so your journeys keep working when StepHook
can't be reached.

The developer tier is free: [`stephook login`](/cli/sign-in/) creates the account, your first site and
its site key in one command, and `stephook link` uploads your drafts to it. The SDK's requests with a
key are listed in [Data collected](/security/data/).

## Send the events to your own analytics

Subscribe with `stephook.on`. The handler gets every event the SDK emits for a journey.

<Code code={forwardEvents} lang="ts" title="forward-events.ts" />

The events are the same ones StepHook receives, so your analytics and StepHook's results agree.
[Connect your analytics](/guides/analytics/) has the code for Google Analytics, Mixpanel, Plausible and others.
