---
title: How a journey is performed
description: What StepHook does on your page when a chatbot, an agent or a test runs a journey, what it does at a confirmation, what it answers with, and the channel each run records.
sidebar:
  order: 5
---

A journey can be walked by hand, and it can be performed: StepHook does the steps on the page for
whoever asked. The ways in are your [own chatbot](/sdk/chatbot/) and the
journey's WebMCP tool. Both call the same function, so a journey behaves the same whichever way it is
reached.

Your code reaches it through [`stephook.tools()`](/sdk/chatbot/), and a test through a helper. Your team
adds the markers, and your product team decides in StepHook which journeys there are. The function is
described here so you know what happens on your page.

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
- A tool does not wait, whether your chatbot or WebMCP calls it. It answers `waiting_for_confirmation` with a message that tells the
  agent to tell the user. From then on the agent asks [the status tool](#ask-how-it-is-going).

## Ask how it is going

While a call's run is going on, the page has a second tool for the agent, named after the first:
`book_visit_status` for `book_visit`. It takes no arguments. It changes nothing on the page and
starts nothing, so an agent can call it as often as it likes.

| Its `status`               | What it means                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `waiting_for_confirmation` | The page still waits for the user.                                                        |
| `ready_to_continue`        | The user is done and there are steps left. Call the first tool to go on with them.        |
| `completed`                | The run is over, with what it read in `results`. `declined` and the others work the same. |
| `not_run`                  | Nothing is going on.                                                                      |

Each answer lists in `changedByUser` the arguments that the user changed on the page.

- **It stays until the user leaves the page where the agent heard the end.** Until then it gives the same
  `status` each time, also when the user's yes took them to another page.
- **A call of the first tool after that starts a new run.** The user can book the same visit twice, and has
  to say yes to each. If the run ended and the agent never heard, its next call says how that
  run ended and starts nothing. The `message` of that answer says so, so the agent can call again.
- **It says when the page lost what was filled in,** such as after the user loaded it again. The `message`
  names the fields that are empty now, and the agent calls the first tool again to fill them in.
- **Nothing on the page moves by itself.** Steps after the user's yes wait for the agent's call.
- **What the page said is told once.** The first answer after the end has `results` and `report`. Later ones
  have them only while your page's [variables](/sdk/variables/) show that the same user is there. If
  your site signs users out without a page load, load the page again or go to another address then. Otherwise,
  if the agent had not asked yet and the journey has no variables, the first answer goes to whoever is there next.
- **It raises no event,** so asking doesn't count in your results.

A name longer than 57 characters is cut before `_status` is added.

## When the user corrects a field

The user can change what a call filled in, at any time. Their value stands:

- **A call leaves it alone,** whatever value it gives. This also holds for a field they filled in
  themselves while the run was going on, and after the page loads again.
- **The agent is told which argument, and not the new value.** The answer lists it in `changedByUser`, and
  its `message` says so, also when the call completes. The agent can ask the user what they chose.
- **The agent can replace it when the user asks.** It names the argument in `replace`, such as
  `{ day: 'Friday', replace: ['day'] }`.

While a run is going on, the tool's `inputSchema` offers `replace` and no longer requires the
arguments of steps that are done, so the agent gives only what changes. If your journey has an argument
of its own called `replace`, that one is used, and what the user changed can't be replaced.

## What it answers with

Every call gets an answer. It never throws.

| `status`                   | What it means                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `completed`                | The steps are done. `goal` says whether the goal was `met`, `not_met` or `unknown`.        |
| `declined`, `abandoned`    | The user said no at a `confirm`, or the visit ended first.                                 |
| `waiting_for_confirmation` | Only from a tool: the page waits for the user. Tell them, then ask its status tool.        |
| `ready_to_continue`        | Only from a status tool: the user is done, and there are steps left.                       |
| `failed`                   | A step went wrong. `error.kind` and `error.step` say which.                                |
| `rejected`                 | Your site refused a value. `error` names the argument and carries your site's own message. |
| `not_run`                  | The page was left as it was. `error.kind` says why.                                        |

A call that ends `rejected` leaves the run where it is. A second call with a corrected value goes on
from there. `results` holds what the journey's `read` steps read, and `report` the fields the goal
reports.

This is what your chatbot gets from `stephook.callTool` for a journey that books a visit. The page waits for the user:

```json
{
  "status": "waiting_for_confirmation",
  "message": "The run is waiting for confirmation on the page, at \"book\". Tell the user. Once they have confirmed, call book_visit again with the same arguments."
}
```

The user said yes, and the tool was called again:

```json
{ "status": "completed", "goal": "met" }
```

The user said no:

```json
{
  "status": "declined",
  "goal": "unknown",
  "message": "The user declined on the page. Do not try again unless they ask."
}
```

Your site refused a value, and `error.message` has its own words:

```json
{
  "status": "rejected",
  "message": "Call again with every argument, the refused ones corrected.",
  "error": {
    "kind": "rejected",
    "step": "day",
    "argument": "day",
    "message": "We are closed that day. Choose another."
  }
}
```

An argument was wrong, so the page wasn't touched:

```json
{
  "status": "not_run",
  "error": {
    "kind": "invalid_arguments",
    "argument": "service",
    "message": "\"service\" must be one of: tyres, full-service."
  }
}
```

A marker is missing from the page:

```json
{
  "status": "failed",
  "error": {
    "kind": "not_found",
    "step": "service",
    "message": "No element on the page has data-stephook=\"service\"."
  }
}
```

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
| `bot`     | Your own code on the page, such as your [chatbot](/sdk/chatbot/).               |
| `test`    | A test.                                                                         |

A run that a person starts and a call then joins takes the channel of that call from there on.

No event says who did one step: a journey has one user. A `transition` does have `isTrusted`, the
browser's own word on whether a person's input did the step. In a run with the channel `webmcp`,
the step where the user pressed the button to approve has `isTrusted: true`.

## In a test

A test performs a journey with [`runJourney`](/sdk/testing/#runjourney) from `@stephook/sdk/testing`. It
calls this function on the `test` channel, presses your own control at each confirmation, and says how
the run went.
