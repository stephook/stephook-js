---
title: SDK
description: Mark your elements, start the SDK, serve your briefs, and see how journeys run on your page.
sidebar:
  label: Overview
  order: 0
---

`@stephook/sdk` runs the journeys your product team publishes, on your real page. Your code does three
things: it marks elements, starts the SDK, and serves briefs from one route. If your site has a chatbot,
it can give it the page's tools too. Your code never holds a journey.

## What you write

- [**Markers**](/sdk/markers/): the two attributes, and which element each kind of step can use.
- [**Serve your briefs**](/sdk/serve-briefs/): one route, in each framework.
- [**Your own chatbot**](/sdk/chatbot/): list the page's tools and call them, with any model.
- [**Events**](/sdk/events/): listen to steps and results in your own code.
- [**Test a journey with Playwright**](/sdk/testing/): run it by its id, with no model.

## How a journey runs

- [**Journeys**](/sdk/journeys/): the seven kinds of step, branches and arguments.
- [**Links**](/sdk/links/): how a link fills a page, and why it never submits.
- [**How a journey is performed**](/sdk/perform/): the one function behind every way in.
- [**Confirmation**](/sdk/confirmation/): your own control, and why nothing skips it.
- [**The observer**](/sdk/observer/): how every run is followed, whoever acts.
- [**Goals and run results**](/sdk/goals/): what "done" means, and the two facts of each run.
- [**Journeys across pages**](/sdk/pages/): how a run goes on after a page load.
- [**Settings and the site bundle**](/sdk/settings/): what StepHook serves your pages.
- [**Why a journey has no step that runs code**](/sdk/no-run-step/).

The [API reference](/api/) lists every export with its types.
