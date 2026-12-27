---
title: Journeys and markers
description: What your product team writes in StepHook, the two attributes your code carries, and who owns which.
sidebar:
  order: 1.5
---

Your product team writes journeys in StepHook, and your developers put two attributes in the page. This
page says what each one is and who owns it, and links to a page on each part of the model.

## A journey

A journey is a task on your site, written as data: the steps a person takes on the page, such as fill
this field, choose that service, confirm. With a name and a description it is a tool that a chatbot or
an agent can call. The SDK then walks the steps on your real page, so the user sees what happens and
presses your own button at every confirmation.
[How a journey is performed](/sdk/perform/) has the detail.

## The two attributes

Your code carries [markers](/sdk/markers/), and nothing else about a journey.

- `data-stephook` is required. It names a kind of thing on the page, such as `book-date` or
  `service-row`. A step finds its element by this key alone, never by visible text or a CSS
  selector.
- `data-stephook-id` is optional. It goes on items that repeat, such as the rows of a list, and
  holds the item's public id, such as the slug in its address. It is never the value a user types
  into a field, never an internal id, and never personal data.

## Who owns what

| Who               | Owns                                              | Where                  |
| ----------------- | ------------------------------------------------- | ---------------------- |
| Your product team | Journeys, and the names and descriptions of tools | The StepHook dashboard |
| Your developers   | The markers, and the SDK install                  | Your code              |
| Both, through CI  | That every marker a journey uses is there         | `npx stephook check`   |

Journeys are written only in the StepHook dashboard. Nothing about a journey
lives in your repository: there is no journey file to commit and nothing to upload. Developers
report the markers they have with [`npx stephook register`](/cli/register/), so the product team
can build on them, and [`npx stephook check`](/cli/check/) fails a build that removes a marker a
live journey uses.

## How a journey is reached

A journey reaches a chatbot or an agent as a tool, in one of two ways:

- **From your own chatbot.** [`stephook.tools()`](/sdk/chatbot/) gives your code the page's tools as
  plain JavaScript, for any model and in any browser.
- **Through WebMCP.** Where the product team turns it on, the SDK also offers the tool to agents in the
  browser, which call it on the same page.

The dashboard calls a journey offered to agents an "action". These pages call it a journey, and what
an agent gets of it a tool.

## The model, page by page

Each part has a page of its own:

- [Markers](/sdk/markers/): the two attributes, and which element each kind of step can use.
- [Journeys](/sdk/journeys/): the stored format, the seven kinds of step, branches and arguments.
- [Your own chatbot](/sdk/chatbot/): how your code lists the page's tools and calls them.
- [How a journey is performed](/sdk/perform/): what happens on your page, whichever way in.
- [The observer](/sdk/observer/): how one observer follows every run, whoever acts, and never
  changes your page.
- [Goals and run results](/sdk/goals/) and [journeys across pages](/sdk/pages/): what a run is,
  its path, goal and channel, idle gaps, and how it goes on after a page load.
- [Events](/sdk/events/): listening on the page, with handlers that only listen.
- [Confirmation](/sdk/confirmation/): your own control, the three levels, and why nothing skips it.
- [Settings and the site bundle](/sdk/settings/): what StepHook serves your pages, the saved copy,
  and what happens with no bundle.
- [Working without an account](/guides/offline/): what runs with no site key, and the privacy promise.
