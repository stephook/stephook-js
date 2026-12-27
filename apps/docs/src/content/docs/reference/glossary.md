---
title: Glossary
description: The words the StepHook docs use, each in a sentence or two, with a link to the page that explains it.
sidebar:
  order: 7
---

**Action.** What the StepHook dashboard and the pages for product teams call a journey offered to
agents. These docs say journey, and call what an agent gets of it a tool.

**Adapter.** A way in to a journey over [`perform`](/sdk/perform/). There are two: the link adapter
and the WebMCP adapter. Each is a file of its own, loaded only when a journey uses it.

**Agent.** Software that does a task on a site for a person, such as an assistant in a browser.
StepHook treats it as the journey's user: it gets no more than the page gives a visitor.

**Allowed hosts.** The hosts your site runs on, listed in the site bundle. On any other host the SDK
runs no journey. See [kill switches](/security/kill-switches/).

**Argument.** A value a journey takes: one for each `fill` and `choose` step, with a schema. A link
carries arguments after the `#`; a WebMCP tool call carries them as input.

**Brief.** A short page of plain Markdown, on your own domain, that tells an agent what your
journeys do and how to write a link to them. Your product team writes it in StepHook; one route on
your server serves it. See [the brief format](/reference/briefs/).

**Catalog.** A page of your site that lists the items a journey can pick from, each row carrying a
public id in `data-stephook-id`. See [journeys, catalogs and briefs](/get-started/concepts/).

**Channel.** What drove a run: `page`, `url`, `webmcp`, `bot` or `test`. It is a tag on the run's
events, never part of the journey. See [the observer](/sdk/observer/).

**Confirmation.** A `confirm` step: the point where the journey waits for the user to press your
own control. It has a level, `ask`, `passkey` or `out-of-band`. Nothing skips it. See
[confirmation](/sdk/confirmation/).

**Element.** A marker key your developers registered with `npx stephook register`, so your product
team can build journeys on it. See [register](/cli/register/).

**Event.** A record the SDK raises on the page as a run moves, such as `run_started` or
`run_ended`. With a site key, events also go to StepHook. See [events](/sdk/events/).

**Goal.** What "done" means for a journey: an element that appears, or a response to one of the
page's requests. Every run records whether it was `met`, `not_met` or `unknown`. See
[goals and run results](/sdk/goals/).

**Intent.** What a journey does, from a fixed list, such as `create.appointment`. See
[intents](/reference/intents/).

**Journey.** A task on your site, written as data: the steps a person takes on the page, on marked
elements. Your product team writes it in StepHook. See [journeys](/sdk/journeys/).

**Kill switch.** A way to stop one journey, every journey on a site, or every journey on every site,
without a release. See [kill switches](/security/kill-switches/).

**Link.** An address of a journey's start page with its arguments after the `#`. The user opens it,
sees the page filled in, and presses your button. A link never gets past the first confirmation.
See [links](/sdk/links/).

**Marker.** The `data-stephook` attribute on an element, which names a kind of thing on the
page. `data-stephook-id` adds a public id to items that repeat. Markers are the only part of a
journey in your code. See [markers](/sdk/markers/).

**Observer.** The part of the SDK that follows every run of a journey on the page, whoever acts. It
listens and never changes the page. See [the observer](/sdk/observer/).

**Path.** How a run went through its steps: `completed`, `declined`, `abandoned` or `failed`. See
[goals and run results](/sdk/goals/).

**Perform.** To do a journey's steps on the page for whoever asked. One function does it for every
way in. See [how a journey is performed](/sdk/perform/).

**Run.** One walk through a journey, by anyone. It records a path, a goal and a channel.

**Settings.** What your product team changes about a published journey without changing its steps:
on or off, its ways in, its tool's name and description, and which confirmations are required. See
[settings and the site bundle](/sdk/settings/).

**Site bundle.** The one signed JSON file StepHook serves your pages: your journeys, catalogs,
briefs, settings, allowed hosts and what is stopped. See [bundle signing](/security/settings-signing/).

**Site key.** The key that names your site to StepHook. Without one, the SDK asks StepHook for
nothing. See [working without an account](/guides/offline/).

**Step.** One action in a journey, on one marked element. There are seven kinds: `fill`, `choose`,
`click`, `waitFor`, `confirm`, `branch` and `read`.

**Tool.** A journey with a name and a description, as an agent sees it. Your
[own chatbot](/sdk/chatbot/) gets it from `stephook.tools()`, and other agents through WebMCP where your
product team turns that on. Its words can change without a release.

**Variable.** A value your page knows about its customer, such as a phone number, that a journey can
fill a field with. Your code sets it; StepHook never receives it. See [variables](/sdk/variables/).

**WebMCP.** A proposed browser standard that lets a page offer tools to agents in the browser. The
SDK supports it through the WebMCP adapter, which is experimental.
