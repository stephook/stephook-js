---
title: Events
description: Listen to every step, confirmation and result on the page, with typed handlers that only listen.
sidebar:
  order: 6.5
---

import { Code } from '@astrojs/starlight/components';
import identify from '../../../samples/identify.ts?raw';
import watchSteps from '../../../samples/watch-steps.ts?raw';

Everything the [observer](/sdk/observer/) sees becomes an event: a run started, a step was done, the
user answered a confirmation, a run ended. Your code can listen to them on the page, to log them,
show them in development or send them to [your own analytics](/guides/analytics/).

<Code code={watchSteps} lang="ts" title="watch-steps.ts" />

## Subscribe

`on(type, handler)` calls the handler for each event of one type, and `on('event', handler)` for
every event. Each handler gets the fields of its type, typed from the event format in
`@stephook/protocol`. `on` returns a function that unsubscribes.

Subscribe before `init` to hear what goes wrong while the SDK starts, such as a bundle it refused.

## Handlers only listen

A handler can't change a run. What it returns is ignored, and it can't stop, skip or retry a step.
When a handler throws, the SDK reports it once as an `sdk_error` event and carries on, so a broken
handler never breaks the page or the journey.

## The events

| Type                | When                                                                        |
| ------------------- | --------------------------------------------------------------------------- |
| `run_started`       | A run began.                                                                |
| `transition`        | A step was done, and the run moved on.                                      |
| `step_error`        | A step went wrong. When the site refuses an input, the run stays at it.     |
| `confirm`           | The user answered a [confirmation](/sdk/confirmation/), or it went stale.   |
| `run_ended`         | A run is over, with its path and goal. See [goals](/sdk/goals/).            |
| `tool_call`         | An agent called a journey's tool, and the call answered.                    |
| `connection`        | A journey was offered as a tool through an agent interface, or couldn't be. |
| `settings_rejected` | A site bundle failed a check. The bundle in use stays.                      |
| `sdk_error`         | Something went wrong inside the SDK or in a handler.                        |

The [events reference](/reference/events/) lists every field of each one. Every event carries the
time and the SDK's version, and where they apply the journey's id, its run and the run's channel. Event type
names never change once released.

## What leaves the page

Your handlers see events on the page only. With a site key, the SDK also sends them to StepHook, in
batches, so your product team can see how journeys go. Without one, it sends nothing anywhere; see
[working without an account](/guides/offline/).

Events hold no value a user typed. Where something was thrown, your handler gets the error itself,
and StepHook gets only its name.

Every event also carries a `pageVisitId`: a random id the SDK makes once for each load of a page.
It says which events came from the same visit to a page, so that a journey started twice on one
page can be told from two visits. It is not stored in the browser and names nobody.

## Join runs with your own analytics

Give `init` a function that returns the ids your analytics uses for the visit and the person. Every event
then carries them, and results can be matched with what you already measure. This is the code for PostHog,
and [Connect your analytics](/guides/analytics/) covers other products:

<Code code={identify} lang="ts" title="main.ts" />

- **StepHook asks it for each event, as the event happens.** After a sign-out it gets the new ids, so one person's
  runs are never filed under another's. There is nothing to reset in StepHook. Your analytics has a call of its own for that.
- **It can't be asynchronous.** An event never waits for an id: the answer could be the next person's.
- **Without an id, the event goes without one.** That is what happens while your analytics is still loading. A
  function that fails is reported once, as an `sdk_error`.
- **An id is text or a number, at most 128 characters.** Never give a name or an email address. StepHook leaves
  out an id with an `@` in it.
- **With the script tag,** call `stephook.init({ identify: … })` in a script after it.
