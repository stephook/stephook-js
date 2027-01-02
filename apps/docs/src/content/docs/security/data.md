---
title: Data collected
description: What a journey event holds, and what never leaves the page.
sidebar:
  order: 4
---

## What the SDK sends

Without a site key, nothing leaves the page. A journey raises events on the page, and they go
nowhere unless your own code subscribes to them.

With a site key, the SDK makes three kinds of request. [Content Security Policy](/security/csp/) lists
their addresses.

- One request for your site bundle.
- One request for a small file that says whether StepHook has
  [stopped every journey](/security/kill-switches/#stephooks-own-switch).
- Batches of journey events, to the address your site bundle names. A batch holds at most 50
  events and 32 KB. It leaves when a run ends, when it is full, at most five seconds after its first
  event, and when the page is left. If the bundle names no address, no event is sent.

## What a journey event holds

An event describes where a journey is, not what the person typed.

- When it happened, and the journey it belongs to.
- A random id for the event and for the run, and a fingerprint of the journey's version.
- Your site key, the release of the site bundle in use, and the SDK's version.
- The ids your own analytics uses for the visit and the person, only if your code gives them
  with [`identify`](/sdk/events/#join-runs-with-your-own-analytics). An id with an `@` in it is left out.
- For a step: which step, where the run went, and for a failure only the kind of failure.
- If you [wrap tools of your own](/sdk/wrap/) on the page: that one ran, whether it worked or threw, and how
  long it took. Also the names of those StepHook has no description for. Never what a tool was given or
  what it answered.
- If you let tools [call your own API](/sdk/api-tools/): which tool ran, how it ended and how long your
  service took. Also the calls you allow, such as `GET /orders/:id`. Never a value,
  a header or an answer.
- If you [say which conversation a call belongs to](/sdk/trace/): the id you give for it, the name of the
  workflow, and the place of the call in it. Never what was said. An id with an `@` in it is left out.
- For the end of a run: how the journey went, whether its goal was met, the step it ended on, how
  long it took, and what drove it (the page, a tool call, your own code, or a test).

The [events reference](/reference/events/) lists every field of every event. StepHook refuses an
event with a field that is not on that list.

## What your server sends

Only if you give the SDK a server key. For [tools you wrapped](/sdk/wrap/), your server then sends
StepHook the names of those tools, and a `tool_ran` event for each call: the tool's name, whether its
function worked or threw, and how long it took. What the tool was given and what it answered never leave
your server.

For work inside [`stephook.trace`](/sdk/trace/) it also sends the id you give, the workflow's name, and how many
calls there were. For a [prompt](/sdk/prompt/) it sends its name and the names of its values, and its text only
if your code says `upload: true`. A value, and the prompt with its values in, never leave your server.

A server key is a secret. StepHook keeps only a hash of it, and a request without a right one is refused.

## What the SDK keeps in the browser

So that a journey can cross page loads, the SDK keeps the state of a run in the tab's
`sessionStorage`: the step it is at, when something last happened, the ids that name the run,
and the ids of the steps whose field the user changed.
It holds no value a person typed on the page, it is never sent anywhere, and it is removed when the
run ends. See [Journeys across pages](/sdk/pages/).

While a journey has an experiment, the tab's `sessionStorage` also keeps the id of the description
the visit was given, so an agent reads the same words on every page. It is the description's id,
the same for everyone who reads it, and says nothing about the visitor.

When the user leaves the page while a tool is [asking for a yes](/sdk/api-tools/#changes-wait-for-a-yes) or its
call is on the way, the tab's `sessionStorage` keeps the tool's name and how far it got until the next page reads
it. With it is a number made from who was signed in, to tell whether the same user is there.
It holds no value and no answer. The list of calls that your code allows is kept too, so a tab tells StepHook of
it once.

## What never leaves the page

- **What a person types.** The SDK doesn't record it. A site's own error message can quote it, so
  an event carries the kind of error and never the message.
- **[Variables](/sdk/variables/).** What your functions return goes into a field on the page. StepHook
  keeps no copy, also not in the page's memory. An event says whether a step used one, never the value.
- **What a tool sends to [your own API](/sdk/api-tools/), and what comes back.** The headers your code gives
  are used once and not kept.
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
  by journey, version and step. The counts are kept until you delete the site or the organization.
- **Traces of failed runs.** For the newest 200 runs per site that failed, were abandoned, or
  completed without meeting their goal, StepHook keeps a copy of the run's events for 30 days, so
  your team can see where it stopped. The copy keeps only named fields: ids, kinds of error, step
  and argument names, durations and the goal's `report` fields.
- **Your analytics.** If your organization adds PostHog or Amplitude as a destination, StepHook
  sends them the same events with your key. Nothing is sent to them otherwise.

A batch from a host that isn't one of your site's allowed hosts is dropped and not stored.

## Deleting your data

An admin can delete [a site](/product-teams/site-settings/#delete-the-site) or
[the organization](/product-teams/members/#delete-the-organization) in the dashboard. It goes offline
within a minute, and can be brought back for seven days. Then StepHook erases it: drafts, published
versions, results, events, tokens and, for an organization, the list of members.

- **Backups** still hold it until they run out, at most 35 days later.
- **The record that a site was deleted,** and by whom, stays with the organization.
- **Runs already sent to your PostHog or Amplitude** are in your account there, and yours to delete.
- **A person's StepHook account** is their own, and stays.
