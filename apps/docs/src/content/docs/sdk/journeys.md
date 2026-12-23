---
title: Journeys
description: What a journey is, who writes it, the seven kinds of step, branches, and where a journey's arguments come from.
sidebar:
  order: 1
---

import { Code } from '@astrojs/starlight/components';
import bookVisit from '../../../samples/book-visit.journey.json?raw';

A journey is a task on your site, written as data: the steps a person takes on your page to get
something done, such as choose a service, pick a day and book. It holds no code. Your product team
writes it in the StepHook dashboard, from the elements your developers have
[marked](/sdk/markers/) and [registered](/cli/register/). It never lives in your repository, and
your application code never runs it.

This page shows a journey as StepHook stores it, so you can read one when you debug a run, look at
a pulled file or review a test. You never write this file. The dashboard calls a journey offered to
agents an "action"; in code and in these pages it is a journey, and its WebMCP form is a tool.

<Code code={bookVisit} lang="json" title="book-visit.journey.json" />

## What a journey holds

- `id`: its name. It never changes once published, because results and links use it.
- `intent`: what kind of task it is, from a fixed list of verbs and objects such as
  `create.appointment`. Results are grouped by intent.
- `goal`: what "done" means on your site. `start` is the element that shows the task has begun;
  `done` is an element that appears, or a response to one of the page's own requests. See
  [goals and run results](/sdk/goals/).
- `steps`: what a person does, in order.
- `expose`: the ways in that the journey is offered by, `url` for [links](/sdk/links/) and `webmcp`
  for agents in the browser. With none, the journey is still followed and measured, and offered to
  no agent.
- `tool`: the name and description agents read. These are the only words of a journey an agent
  sees.
- `start`: the path of the page the journey starts on. Links need it. With it, agents are offered the
  journey's tool only on that page and while a run goes on. Without it, they are offered it on every
  page. See [when agents are offered the tool](/guides/single-page-apps/#when-agents-are-offered-the-tool).

The [journey format](/reference/journey-format/) lists every field. `@stephook/protocol` publishes
it as a JSON Schema, and StepHook refuses a journey with a field the schema doesn't have.

## The seven kinds of step

Every step names one marked element by its `data-stephook-key`, and does one of seven things with
it. There are no others, and no step runs code.

| Kind      | What happens                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------ |
| `fill`    | A value is typed into the marked field. The value is an argument of the journey.                                         |
| `choose`  | An option is picked from the marked list. The option is an argument too, optionally from a catalog.                      |
| `click`   | The marked button or link is pressed.                                                                                    |
| `waitFor` | The run waits for the marked element to appear, or for the page to reach an address.                                     |
| `confirm` | The user approves on your site's own control. Nothing gets past it without them. See [confirmation](/sdk/confirmation/). |
| `branch`  | The run waits for the first of several marked elements to appear, and goes on with that one's steps.                     |
| `read`    | The value of a marked visible element is returned to whoever performed the journey, such as a price.                     |

A step is done when the page shows it was done, whoever did it: a person typing, a link filling the
field, or an agent calling the journey's tool. The [observer](/sdk/observer/) watches for that.

A `fill`, `choose` or `read` step can be `optional`. A step can have its own `id`, which events and
arguments use; without one, its id is its marker. A step can also set a `timeout`, and a `maxGap`:
how long nothing may happen on the page at that step before the run is given up as stale.

## Branches

A page can go more than one way: times are free or they aren't, a card is accepted or refused. A
`branch` lists the cases, each with the marker that shows it and the steps that follow. The run
takes the first case whose marker appears, and goes on after the branch when that case's steps are
done. In the sample, the run picks the first time when times show up, and waits for them when the
page says there are none yet.

## Arguments

A journey's arguments are its `fill` and `choose` steps, by step id. Each step's `schema` is a JSON
Schema that says what the value may be, with a `description` an agent reads. The sample takes two:
`service` and `visit-date`. They are checked before anything on the page is touched.

A `choose` step with `from` takes its value from a [catalog](/get-started/concepts/): a page of your
site that lists the items, each with its public id in `data-stephook-value`. The option picked is
the one whose value matches.

Passwords, payment details and one-time codes are never arguments of a journey offered by link.
[`stephook check`](/cli/check/) fails a journey that would take one; the user types those on the
page.
