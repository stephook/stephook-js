---
title: How a journey is performed
description: The one function behind every way in to a journey, what it does at a confirmation, what it answers with, and the channel each run records.
draft: true
sidebar:
  order: 5
---

import { Code } from '@astrojs/starlight/components';
import performInATest from '../../../samples/perform-in-a-test.ts?raw';

A journey can be walked by hand, and it can be performed: StepHook does the steps on the page for
whoever asked. The ways in for an agent are a [link to the page](/sdk/links/) and the journey's WebMCP tool.
Both call the same function, so a journey behaves the same whichever way it is reached.

You don't call this function to build a feature. Your team adds markers, and your product team
decides in StepHook which journeys agents get. The function is described here so you know what
happens on your page, and so you can use it in a test.

## What it does

- **It uses the real page.** It fills the fields and clicks the buttons that carry your markers,
  as a person would. It calls no API of your site and no protocol, and it puts nothing on `window`.
- **It checks the arguments first.** The values for the journey's `fill` and `choose` steps are
  checked against their schemas. If one is wrong, nothing on the page is touched.
- **The same run follows.** The observer sees each action as it sees a person's, and it is still
  the only thing that moves the run.
- **It loads only when needed.** The code is a file of its own. A page loads it the first time a
  journey is performed.

## At a confirmation

At a `confirm` step it waits. Only the user answers, on your site's own control. The function never
operates that control, and no argument or option skips the step.

- When the user approves, it goes on with the steps that follow.
- When the user declines, the run ends `declined`.
- The WebMCP tool does not wait. It answers `waiting_for_confirmation` with a message that tells the
  agent to tell the user. The agent calls the tool again with the same arguments:
  - while the user has not answered, it gets `waiting_for_confirmation` again;
  - once the user has approved, the call goes on with the steps that follow;
  - when the run ended while the agent was away, the first call after it says how that run ended,
    with the values it read. It does not start the task again.

## What it answers with

Every call gets an answer. It never throws.

| `status`                | What it means                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `completed`             | The steps are done. `goal` says whether the goal was `met`, `not_met` or `unknown`.        |
| `declined`, `abandoned` | The user said no at a `confirm`, or the visit ended first.                                 |
| `failed`                | A step went wrong. `error.kind` and `error.step` say which.                                |
| `rejected`              | Your site refused a value. `error` names the argument and carries your site's own message. |
| `not_run`               | The page was left as it was. `error.kind` says why.                                        |

A call that ends `rejected` leaves the run where it is. A second call with a corrected value goes on
from there. `results` holds what the journey's `read` steps read, and `report` the fields the goal
reports.

The kinds of `not_run`:

| `error.kind`        | Why                                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| `invalid_arguments` | An argument is missing or does not fit its schema.                                                    |
| `not_started`       | The journey starts on another page.                                                                   |
| `busy`              | Another call of the same journey is still running.                                                    |
| `cancelled`         | The caller stopped the call. The run stays where it is.                                               |
| `not_registered`    | No journey has this id on the page.                                                                   |
| `turned_off`        | The journey is turned off, stopped by a kill switch, or the page is on a host the site does not list. |

## The channel of a run

Every run records what drove it. The channel is in every event of the run, such as
`run_started`, `transition` and `run_ended`, and nowhere in the journey.

| `channel` | The run was driven by                                                           |
| --------- | ------------------------------------------------------------------------------- |
| `page`    | Nobody performed it: a person, or an agent that uses the page as a person does. |
| `webmcp`  | An agent that called the journey's tool.                                        |
| `url`     | A [link](/sdk/links/) that filled the page.                                     |
| `bot`     | Code on the page that called `perform`.                                         |
| `test`    | A test.                                                                         |

A run that a person starts and a call then joins takes the channel of that call from there on.

No event says who did one step: a journey has one user. A `transition` does have `isTrusted`, the
browser's own word on whether a person's input did the step. In a run with the channel `webmcp`,
the step where the user pressed the button to approve has `isTrusted: true`.

## In a test

`stephook.journey(id)` gives a journey by its id, and its `perform` does the steps. Pass
`channel: 'test'` so the run is not counted with real ones.

<Code code={performInATest} lang="ts" title="perform-in-a-test.ts" />

To stop a call, pass an `AbortSignal` as `signal`. The run stays, and a later call goes on from
where it is.
