---
title: The observer
description: How one observer follows every run from the page's own events, whoever acts, and why StepHook never changes your page.
sidebar:
  order: 3
---

The observer is the part of the SDK that follows journeys on your page. There is one, it is always
on where a journey is active, and it follows every run the same way: from the events your page
already raises, such as input, change, click and the requests your page sends.

## Whoever acts

The observer doesn't ask who is acting. A person typing, a link that filled the form, an agent that
called the journey's tool and your own chatbot all look the same to it: something happened to a
marked element, and the step is done or it isn't. That is why a journey never says who walks it.
There is one user, and the steps are the same for everyone.

What it does record is what drove the run, as the run's channel:

| Channel  | The run was driven by                                     |
| -------- | --------------------------------------------------------- |
| `page`   | Nobody performed it: a visitor did the steps on the page. |
| `url`    | A [link](/sdk/links/) that filled the page.               |
| `webmcp` | An agent that called the journey's tool in the browser.   |
| `bot`    | Your own code, such as your site's chatbot.               |
| `test`   | A test, through the handle in `@stephook/sdk/testing`.    |

Each step event also says whether the browser marked the input as a person's own, as `isTrusted`.
These are tags for results, not rules: a run counts the same whatever drove it.

## It only reads

The observer never changes your page. It adds no label, no text, no dialog and no widget, and
nothing hidden for agents only. StepHook ships no interface on your pages in production. When a
journey works badly because of the page, such as a field with no label or an error nobody can
see, the fix goes into your own code, where every visitor gets it.

When a journey is performed, by a link, a tool or a test, the SDK fills and clicks your real
elements as a person would, and the observer follows that like any other input. It never presses
the control of a [`confirm`](/sdk/confirmation/) step: only the user does.

## What it follows

A run starts the first time someone acts inside the goal's `start` element or on the first step's
element, or when the journey is performed. A journey whose first step nobody acts on, such as a
`waitFor`, starts when its `start` element appears. From then on,
the observer moves the run from step to step as the page shows each one done, takes the branch whose
marker appears, and notes when the goal is met. It goes on across page loads in the same tab; see
[journeys across pages](/sdk/pages/).

A run ends with two facts, its path and its goal; see [goals and run results](/sdk/goals/). Each
move is an [event](/sdk/events/) you can listen to.

When a step's element is missing, hidden, the wrong kind or found twice, the run fails at that step
and the event names the marker, so you know what to fix. See [markers](/sdk/markers/).
