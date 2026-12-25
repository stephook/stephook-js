---
title: Journeys, catalogs and briefs
description: The three things your product team writes in StepHook, the two attributes your code carries, who owns which, and how they map to MCP.
sidebar:
  order: 1.5
---

StepHook has three things your product team writes, and two attributes your developers put in the
page. This page says what each one is and who owns it, and links to a page on each part of the
model.

## The three things

**A journey** is a task on your site, written as data: the steps a person takes on the page, such
as fill this field, choose that service, confirm. When an agent opens a journey, the SDK walks those
steps on your real page, so the user sees what happens and presses your own button at every
confirmation. In code, running a journey is called [`perform`](/sdk/perform/).

**A catalog** is a page of your site that lists things an agent can pick from, such as your
services or your products. Each row carries a public id. A journey's argument can name a catalog,
so an agent reads the ids there and then puts the one it wants in a link.

**A brief** is a short page of plain Markdown on your own domain that describes one or more tasks,
such as `your-site.example/steps/book`. Someone gives an agent the address with a request ("book me
a haircut"). The agent reads the brief and writes a link to the right journey. StepHook writes the
text from a fixed template; see the [brief format](/reference/briefs/).

## The two attributes

Your code carries [markers](/sdk/markers/), and nothing else about a journey.

- `data-stephook-key` is required. It names a kind of thing on the page, such as `book-date` or
  `service-row`. A step finds its element by this key alone, never by visible text or a CSS
  selector.
- `data-stephook-value` is optional. It goes on items that repeat, such as the rows of a list, and
  holds the item's public id, such as the slug in its address. It is never the value a user types
  into a field, never an internal id, and never personal data.

## Who owns what

| Who               | Owns                                      | Where                  |
| ----------------- | ----------------------------------------- | ---------------------- |
| Your product team | Journeys, catalogs and briefs             | The StepHook dashboard |
| Your developers   | The markers, and the SDK install          | Your code              |
| Both, through CI  | That every marker a journey uses is there | `npx stephook check`   |

Journeys, catalogs and briefs are written only in the StepHook dashboard. Nothing about a journey
lives in your repository: there is no journey file to commit and nothing to upload. Developers
report the markers they have with [`npx stephook register`](/cli/register/), so the product team
can build on them, and [`npx stephook check`](/cli/check/) fails a build that removes a marker a
live journey uses.

## How a journey is reached

Your application code never starts a journey. An agent reaches one in one of two ways:

- **By link.** Every journey offered by link has an address: its start page, with its values after
  the `#`, such as `/book#sh.journey=book&sh.date=2027-02-04`. The SDK reads the values and runs the
  journey up to its first confirmation. See [links](/sdk/links/).
- **Through WebMCP.** Where the product team turns it on, the SDK offers a journey to agents in the
  browser as a WebMCP tool, which fills and clicks the same page.

The dashboard calls a journey offered to agents an "action". These pages call it a journey, and
its WebMCP form a tool.

## How they map to MCP

If you know the Model Context Protocol, the three things line up with its three building blocks:

| StepHook | MCP                     | Why                                                            |
| -------- | ----------------------- | -------------------------------------------------------------- |
| Journey  | A tool                  | Something the agent can do, with arguments.                    |
| Catalog  | A resource              | Something the agent can read: the ids to pick from.            |
| Brief    | A prompt, at an address | Text that sets up a task, fetched from a URL on your own site. |

StepHook keeps its own words because each one is narrower than the MCP term. A journey only ever
fills and clicks your visible page and stops for the user's confirmation, which an MCP tool need
not do. A catalog is one of your own pages, not any data. And a brief is documentation an agent
reads, never instructions it must follow. The WebMCP adapter is the one place a journey becomes an
actual tool.

## The model, page by page

Each part has a page of its own:

- [Markers](/sdk/markers/): the two attributes, and which element each kind of step can use.
- [Journeys](/sdk/journeys/): the stored format, the seven kinds of step, branches and arguments.
- [Links](/sdk/links/): how a link fills a page, why it stops at the first confirmation, and what
  the part after the `#` protects.
- [How a journey is performed](/sdk/perform/): the one function behind every way in.
- [The observer](/sdk/observer/): how one observer follows every run, whoever acts, and never
  changes your page.
- [Goals and run results](/sdk/goals/) and [journeys across pages](/sdk/pages/): what a run is,
  its path, goal and channel, idle gaps, and how it goes on after a page load.
- [Events](/sdk/events/): listening on the page, with handlers that only listen.
- [Confirmation](/sdk/confirmation/): your own control, the three levels, and why nothing skips it.
- [Settings and the site bundle](/sdk/settings/): what StepHook serves your pages, the saved copy,
  and what happens with no bundle.
- [Working without an account](/guides/offline/): what runs with no site key, and the privacy promise.
