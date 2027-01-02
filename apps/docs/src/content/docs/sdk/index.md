---
title: SDK
description: Mark your elements, start the SDK, give your chatbot the page's tools, and see how journeys run on your page.
sidebar:
  label: Overview
  order: 0
---

`@stephook/sdk` runs the journeys your product team publishes, on your real page. Your code does two
things: it marks elements and starts the SDK. If your site has a chatbot,
it can give it the page's tools too. Your code never holds a journey.

## What you write

- [**Markers**](/sdk/markers/): the two attributes, and which element each kind of step can use.
- [**Your own chatbot**](/sdk/chatbot/): list the page's tools and call them, with any model.
- [**Your own tools**](/sdk/wrap/): keep them in your code, with descriptions your product team can change.
- [**Your own API**](/sdk/api-tools/): list the calls that tools may make, as the signed-in user.
- [**One conversation or job**](/sdk/trace/): group its tool calls, to see what ran and what was skipped.
- [**Prompts**](/sdk/prompt/): keep yours as the fallback, and let your product team publish a new one.
- [**Events**](/sdk/events/): listen to steps and results in your own code.
- [**Test a journey with Playwright**](/sdk/testing/): run it by its id, with no model.

## How a journey runs

- [**Journeys**](/sdk/journeys/): the seven kinds of step, branches and arguments.
- [**How a journey is performed**](/sdk/perform/): what happens on your page, whichever way in.
- [**Confirmation**](/sdk/confirmation/): your own control, and why nothing skips it.
- [**The observer**](/sdk/observer/): how every run is followed, whoever acts.
- [**Goals and run results**](/sdk/goals/): what "done" means, and the two facts of each run.
- [**Journeys across pages**](/sdk/pages/): how a run goes on after a page load.
- [**Settings and the site bundle**](/sdk/settings/): what StepHook serves your pages.
- [**Why a journey has no step that runs code**](/sdk/no-run-step/).

The [API reference](/api/) lists every export with its types.
