---
title: Goals and run results
description: What a journey's goal is, the two facts every run records, and how to read them.
sidebar:
  order: 4
---

import { Code } from '@astrojs/starlight/components';
import runResults from '../../../samples/run-results.ts?raw';

A journey's goal says what "done" means on your site: an element that appears, or a response to
one of the page's own requests. The steps say how a visitor gets there. A run is one walk through
the journey, by a person or by an agent.

## Two facts for every run

A run records how the journey went and whether its goal was met. They are two separate facts.

| Fact   | Value       | What it means                                                                  |
| ------ | ----------- | ------------------------------------------------------------------------------ |
| `path` | `completed` | Every required step on the branch taken was finished, each `confirm` included. |
|        | `declined`  | The user said no at a `confirm`.                                               |
|        | `abandoned` | The visit ended before the steps were done.                                    |
|        | `failed`    | A step went wrong. The event names the step and the kind of error.             |
| `goal` | `met`       | The goal's done condition was seen.                                            |
|        | `not_met`   | The goal was checked and failed, such as by a response with status 422.        |
|        | `unknown`   | Nothing was seen before the run ended.                                         |

They are kept apart because the mixed cases are the ones worth looking at:

- **Met without completing.** The order went through, and the visitor left before the last
  confirmation. Or they reached the goal by a route the journey doesn't describe.
- **Completed without meeting.** Every step was done, and the site still refused. The steps or the
  page need a look.

## The goal never ends a run early

When the goal is met in the middle of a journey, the run records it and goes on. It ends when its
steps are done, or when one of the other paths ends it. A run whose goal is met while a required
`confirm` is unanswered stays open. If the visitor leaves without answering, it ends `abandoned`
and `met`.

A failed check is recorded the same way. A visitor whose form the site refuses can correct it and
send it again, and the run ends `completed` and `met`.

After the last step, the run waits up to 30 seconds for the goal. If nothing comes, it ends
`completed` and `unknown`.

A journey can end on a branch that reads the site's own error message. That run ends `completed`
and `not_met`: the steps were done, and the site said no.

## When nobody comes back

A journey has no overall time limit. A long form may take a visitor twenty minutes, and that is
fine while they are at it. What ends a run is a gap: nothing has happened on the page for too long
while the run is at one step.

| Step                      | The gap that ends the run             |
| ------------------------- | ------------------------------------- |
| `fill`, `choose`, `click` | 2 minutes                             |
| `confirm`                 | 5 minutes                             |
| `waitFor`                 | 10 minutes                            |
| `read`, `branch`          | The gap of the step before carries on |

- **Anything the visitor does starts the gap again**, whether or not it is part of the journey.
- **One step can have its own gap.** Your product team sets `maxGap`, in milliseconds, on that
  step. There is no setting for the whole journey.
- **A stale run is over.** It ends `abandoned`, the `run_ended` event has `reason: 'stale'` and the
  step it stopped at, and its goal stays what it was. Coming back later does not continue it. Doing
  the journey's first step starts a new run.

```json
{ "confirm": "pay", "maxGap": 600000 }
```

## Success is a view

StepHook stores no "success" field. Read it from the two facts, in the way that suits the question:

- **The goal was met**, however the visitor got there.
- **The path was completed and the goal met**: the journey worked as designed.

<Code code={runResults} lang="ts" title="run-results.ts" />

The `run_ended` event holds no value a person typed and none of the site's messages.
