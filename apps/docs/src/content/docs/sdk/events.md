---
title: Events
description: Listen to every step, confirmation and result on the page, with typed handlers that only listen.
sidebar:
  order: 6.5
---

import { Code } from '@astrojs/starlight/components';
import watchSteps from '../../../samples/watch-steps.ts?raw';

Everything the [observer](/sdk/observer/) sees becomes an event: a run started, a step was done, the
user answered a confirmation, a run ended. Your code can listen to them on the page, to log them,
show them in development or send them to your own analytics.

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
| `partial_fill`      | A link left values for the user to fill: their names, never the values.     |
| `unknown_journey`   | A link named a journey the site doesn't have.                               |
| `link_ignored`      | A link was read and not acted on.                                           |
| `link_performed`    | A link did what it could, up to the first confirmation or button.           |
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
and StepHook gets only its name. To join runs with your own analytics, give the SDK the ids you
already use with `identify({ sessionId, personId })`: never a name or an email address.

Every event also carries a `pageVisitId`: a random id the SDK makes once for each load of a page.
It says which events came from the same visit to a page, so that a journey started twice on one
page can be told from two visits. It is not stored in the browser and names nobody.
