---
title: Journeys across pages
description: How a run goes on after a page load, what is kept in the browser for it, and when a kept run ends.
sidebar:
  order: 6
---

A journey often spans several pages: a quote form, then the results, then the checkout. Each page
loads the SDK afresh. The run goes on anyway, as one run with one id, because the SDK keeps its
state in the tab's `sessionStorage` and picks it up on the next page.

You don't have to do anything for this. Load the SDK on every page of the journey, as on the first.

## What is kept

One entry per journey, under `stephook.run.<journey id>`:

- The run's id, the step it is at, and whether its goal was seen.
- When something last happened.
- The channel that drives the run, and the version of the settings it started on.
- Which steps a call performed, by step id, and which of the fields the user changed since. Never what
  they put there.
- A click, or an answer at a `confirm`, that may be what led to the next page.
- Whether an agent still has to hear how the run went, and the address of the page where it heard.

It holds no value anyone typed on the page and none of your site's messages. It is never sent
anywhere. It is removed when the run ends, however it ends. `sessionStorage` belongs to one tab, so a second tab has
runs of its own.

## Leaving a page ends nothing

When a page unloads, the run is saved and not ended: the visitor may be on their way to the
journey's next page. The page that loads next decides.

- **Within the gap of the step,** the run goes on. A visitor can take a detour to another page of
  your site and come back.
- **After the gap,** the run ends `abandoned`, with `reason: 'stale'` and the step it stopped at. It
  ends once, and never resumes. See [When nobody comes back](/sdk/goals/#when-nobody-comes-back).
- **After a day,** a kept run is dropped without an event.

A visitor who closes the tab ends no run: nothing loads to say so.

When a visitor goes back, the browser may show the earlier page as they left it, without loading it.
The run goes on from where the later pages took it, or is over if it ended there.

## Waiting for a page

A journey has no step that goes to a page. Your site does that, by its own links and forms. A
`waitFor` step can name the page the visitor should arrive on:

```json
{ "id": "details-page", "waitFor": { "url": "/book/details" } }
```

- `url` is the page's path, with no query and no fragment. On a site that routes with `#`, it is the
  route inside the hash. A `*` stands for one segment, as in
  `/orders/*`.
- The step needs an `id`, because it has no marker to be named after.
- If another page loads, the run stays at this step and fails there with `timeout`, so the result
  names the step.

## Versions never mix

- **The journey.** If the journey changed between two pages, the kept run ends `abandoned` with
  `reason: 'journey_changed'`. Doing the first step starts a run on the new version.
- **Settings.** A run finishes on the settings it started on. A change your product team publishes
  in the middle of a run reaches the next run.
- **A journey that changes while the page is open.** When a new bundle arrives with other steps
  for a journey, the run in progress stops there and ends `abandoned` with `journey_changed`.

## Calls and pages

A page load ends the call that was performing the journey, and leaves the run. The
[status tool](/sdk/perform/#ask-how-it-is-going) is there on the next page too, and calling the
journey's own tool goes on from where the run is. The steps a call already did on
an earlier page are left as they are.

If the same page loads again and its form comes back empty, a call with the same arguments fills the form in again: with
the arguments, and with what your page gives for each [variable](/sdk/variables/) at that moment.
A field the user had changed is left to them, also one with a variable, and the agent
[is told which one](/sdk/perform/#when-the-user-corrects-a-field).
