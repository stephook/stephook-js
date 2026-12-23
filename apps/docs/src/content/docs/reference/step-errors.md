---
title: Step errors
description: The five ways a step can go wrong, what each one means for the run, and what to fix.
sidebar:
  order: 3
---

When a step goes wrong, the SDK raises a `step_error` [event](/sdk/events/) with an `errorKind`. There
are five kinds, and a kind is never renamed or removed. Your product team sees the
same thing in the words of the [Results page](/product-teams/results/#reading-a-failed-run).

| `errorKind`    | What happened                                                                       | The run               |
| -------------- | ----------------------------------------------------------------------------------- | --------------------- |
| `not_found`    | No element on the page has the step's marker.                                       | Ends `failed`         |
| `not_operable` | An element has the marker, but a person couldn't use it now, or it's the wrong one. | Ends `failed`         |
| `rejected`     | Your site refused the value, as it would for anyone.                                | **Stays at the step** |
| `timeout`      | The step waited as long as it may, and the page never showed it done.               | Ends `failed`         |
| `unexpected`   | The page did something the journey doesn't describe.                                | Ends `failed`         |

## `not_found`

The SDK looks for the marker for up to 10 seconds, because a page may still be drawing. It never uses
another element in its place.

- **Is the key in your code?** [`npx stephook check`](/cli/check/) compares the journey with your source,
  and names a key that is gone.
- **Is the element on this page?** The step before may lead somewhere else than the journey expects.
- **Does it have the right value?** For a row in a list, the step names a `data-stephook-value` too.

## `not_operable`

The element is there, but it is hidden, disabled or covered by something else. Or it can't be used for
this step, and the event's `problem` says why:

| `problem`    | What it means                                                                              |
| ------------ | ------------------------------------------------------------------------------------------ |
| `missing`    | Goes with `not_found`: nothing has the marker.                                             |
| `wrong_kind` | The marker is on an element this kind of step can't use, such as a wrapper round a field.  |
| `repeated`   | Several elements a person can see have the marker, so the SDK can't tell which one to use. |

[Markers](/sdk/markers/) lists the element each kind of step can use. A cookie banner over a button is
a common cause of a covered element.

## `rejected`

Your site said no to a value: a date in the past, or a ZIP code it doesn't serve. This is the only kind
a run recovers from. The user corrects the field, or an agent calls again with another value, and the
run goes on from the same step.

The event says that the value was refused, and never what it was or what your site's message said.

## `timeout`

Each step waits 30 seconds by default, and a `confirm` waits 5 minutes. Your product team can set a
longer wait on a slow step. Look at whether the page does show what the step waits for: the element of
a `waitFor`, one of the cases of a `branch`, or the page named by its `url`.

## `unexpected`

The run was at one step, and the page moved in a way the journey has no place for. If it happens often,
your page has a path that the journey should have as a [branch](/sdk/journeys/#branches).

## Hear them in your own code

[Check that it works](/get-started/verify/#hear-when-a-step-fails) has a handler that says which marker
failed and why. The [events reference](/reference/events/#step_error) lists every field.

A call that performs a journey answers with the same kinds, and with a few of its own for a call that
never started. See [what it answers with](/sdk/perform/#what-it-answers-with).
