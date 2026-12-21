---
title: Data collected
description: What a journey event holds, and what never leaves the page.
draft: true
sidebar:
  order: 4
---

## What the SDK sends today

Without a site key, nothing leaves the page. A journey raises events on the page, and they go
nowhere unless your own code subscribes to them.

With a site key, the SDK makes two kinds of request. See
[Content Security Policy](/security/csp/).

- One request for your site bundle.
- Batches of journey events, to the address your site bundle names. A batch holds at most 50
  events and 32 KB. It leaves when a run ends, when it is full, at most five seconds after its first
  event, and when the page is left. If the bundle names no address, no event is sent.

## What a journey event holds

An event describes where a journey is, not what the person typed.

- When it happened, and the journey it belongs to.
- A random id for the event and for the run, and a fingerprint of the journey's version.
- Your site key, the release of the site bundle in use, and the SDK's version.
- The ids your own analytics uses for the visit and the person, only if your code gives them
  with `stephook.identify`.
- For a step: which step, where the run went, and for a failure only the kind of failure.
- For the end of a run: how the journey went, whether its goal was met, the step it ended on, how
  long it took, and what drove it (the page, a tool call, a link, your own code, or a test).

The [events reference](/reference/events/) lists every field of every event. StepHook refuses an
event with a field that is not on that list.

## What the SDK keeps in the browser

So that a journey can cross page loads, the SDK keeps the state of a run in the tab's
`sessionStorage`: the step it is at, when something last happened, and the ids that name the run.
It holds no value a person typed on the page, it is never sent anywhere, and it is removed when the
run ends. See [Journeys across pages](/sdk/pages/).

A run that a [link](/sdk/links/) started also keeps the link's values that a later page still has
to fill, until the link is done. A value for a password, payment or one-time-code field is never
kept, and never filled.

## What never leaves the page

- **What a person types.** The SDK doesn't record it. A site's own error message can quote it, so
  an event carries the kind of error and never the message.
- **Response bodies.** A journey can name fields of a response to report. Only those fields are
  read, and they are in the event that ends the run. Nothing else of the response is.
- **What was thrown.** When something goes wrong inside the SDK, your handlers get the error. An
  error's message can quote anything, so StepHook receives only its name, such as `TypeError`.
- **A page's content,** other than what a `read` step returns to the agent that asked for it.

## What StepHook stores

- **Events** are kept in your organization's region, filed by organization, site and day, as the
  page sent them. StepHook adds when it received them, and the organization and site they belong
  to. It stores no IP address and no cookie.
- **The browser.** StepHook reads the browser's name and major version, such as Chrome 143, from
  the `User-Agent` header that every request carries, and keeps those two with each event. The
  name is one of Chrome, Edge, Safari, Firefox or "other". The header itself is not stored or
  logged. The version helps tell a change in a browser from a change in your site.
- **Raw events are deleted after 90 days.** The results your team sees are counts built from them
  by journey, version and step.
- **Traces of failed runs.** For the newest 200 runs per site that failed, were abandoned, or
  completed without meeting their goal, StepHook keeps a copy of the run's events for 30 days, so
  your team can see where it stopped. The copy keeps only named fields: ids, kinds of error, step
  and argument names, durations and the goal's `report` fields.
- **Your analytics.** If your organization adds PostHog or Amplitude as a destination, StepHook
  sends them the same events with your key. Nothing is sent to them otherwise.

A batch from a host that isn't one of your site's allowed hosts is dropped and not stored.

## Planned

How long results are kept, and deleting an organization's data on request from the dashboard.
